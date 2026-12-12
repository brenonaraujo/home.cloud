#!/usr/bin/env python3
"""Testes de lab_stacks.py (stdlib unittest). Rodar: python3 .github/scripts/lab_stacks_test.py"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import lab_stacks as ls  # noqa: E402

D = "sha256:" + "a" * 64


class Images(unittest.TestCase):
    def test_tag_e_digest_passa(self):
        errs, refs = ls.check_images(f"services:\n  a:\n    image: ghcr.io/x/y:1.2.3@{D}\n")
        self.assertEqual(errs, [])
        self.assertEqual(refs, [f"ghcr.io/x/y@{D}"])

    def test_registry_com_porta(self):
        errs, _ = ls.check_images(f"    image: localhost:5000/x:1@{D}\n")
        self.assertEqual(errs, [])

    def test_sem_digest_falha(self):
        errs, _ = ls.check_images("    image: nginx:1.27\n")
        self.assertEqual(len(errs), 1)

    def test_so_digest_falha(self):
        errs, _ = ls.check_images(f"    image: nginx@{D}\n")
        self.assertEqual(len(errs), 1)

    def test_latest_falha_mesmo_com_digest(self):
        errs, _ = ls.check_images(f"    image: nginx:latest@{D}\n")
        self.assertIn("latest", errs[0])

    def test_sem_imagem_falha(self):
        errs, _ = ls.check_images("services: {}\n")
        self.assertTrue(errs)


class FakeEnv(unittest.TestCase):
    def test_variaveis_e_escape(self):
        env = ls.fake_env("a: ${FOO:?x}\nb: ${BAR:-1}\nc: $${NAO}\n")
        self.assertEqual(sorted(env), ["BAR", "FOO"])

    def test_imagem_com_padrao_fica_sem_valor(self):
        env = ls.fake_env(f"    image: ${{IMG:-x/y:1@{D}}}\n    environment:\n      - K=${{K:?}}\n")
        self.assertEqual(sorted(env), ["K"])

    def test_imagem_sem_padrao_recebe_falso(self):
        self.assertIn("IMG", ls.fake_env("    image: ${IMG}\n"))


class Secrets(unittest.TestCase):
    def scan(self, text, name="stack.yml"):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / name
            p.write_text(text)
            return ls.find_secrets(p)

    def test_referencias_passam(self):
        ok = "\n".join([
            "      - GF_AUTH_GENERIC_OAUTH_CLIENT_SECRET=${GRAFANA_OAUTH_CLIENT_SECRET}",
            '      AUTHENTICATION_API_KEY: "${AUTHENTICATION_API_KEY:?defina}"',
            "      - --client-secret=${N8N_OIDC_CLIENT_SECRET:?defina}",
            "      - GF_AUTH_GENERIC_OAUTH_TOKEN_URL=https://auth.example/application/o/token/",
            "      DB_PASSWORD_FILE: /run/secrets/db_password",
            "  cf_tunnel_token:",
            "      - source: cf_tunnel_token",
            "      URI: postgres://${U}:${P}@db:5432/x",
            "      - N8N_SECURE_COOKIE=true",
        ])
        self.assertEqual(self.scan(ok), [])

    def test_literal_em_chave_sensivel(self):
        self.assertTrue(self.scan("      - GF_SECURITY_ADMIN_PASSWORD=hunter2hunter2"))
        self.assertTrue(self.scan('      AUTHENTICATION_API_KEY: "B6D711FCDE4D4FD5936544120E713976"'))

    def test_flag_de_comando(self):
        self.assertTrue(self.scan("      - --cookie-secret=Zm9vYmFyYmF6cXV4cXV1eHh4eHh4eHh4eHg="))

    def test_credencial_em_url(self):
        self.assertTrue(self.scan("      DATABASE_CONNECTION_URI: postgresql://evo:s3nha@db:5432/evo"))

    def test_padroes_conhecidos_tambem_em_md(self):
        self.assertTrue(self.scan("token ghp_" + "A" * 36, "README.md"))
        self.assertTrue(self.scan("-----BEGIN OPENSSH PRIVATE KEY-----", "README.md"))
        self.assertTrue(self.scan(
            "curl -X POST https://p.example/api/stacks/webhooks/0f6b2c1e-1111-2222-3333-444455556666",
            "README.md"))

    def test_marcador_de_excecao(self):
        self.assertEqual(self.scan("      - PASSWORD=naoesegredo  # lab-ci: allow-secret"), [])


class Stacks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name) / "deploy/lab"
        for name, body in {
            "a-b": "x-lab:\n  kind: compose\n  smoke_url: https://a.example/healthz\nservices: {}\n",
            "c": "services: {}\n",
        }.items():
            (self.root / name).mkdir(parents=True)
            (self.root / name / "stack.yml").write_text(body)
        (self.root / "README.md").write_text("x")

    def tearDown(self):
        self.tmp.cleanup()

    def test_paths(self):
        r = self.root.as_posix()
        got = ls.stacks_from_paths([f"{r}/a-b/stack.yml", f"{r}/README.md", f"{r}/c/x/y.yaml", "outro/z"], self.root)
        self.assertEqual(got, ["a-b", "c"])

    def test_stack_file_only(self):
        import unittest.mock as m
        r = self.root.as_posix()
        with m.patch.object(ls, "git_changed", return_value=[f"{r}/a-b/README.md", f"{r}/a-b/x.sql", f"{r}/c/stack.yml"]), \
             m.patch.object(ls, "LAB", self.root), m.patch("builtins.print") as out:
            ls.main(["changed", "--base", "x", "--head", "y", "--stack-file-only"])
            self.assertEqual(out.call_args[0][0], '["c"]')
            ls.main(["changed", "--base", "x", "--head", "y"])
            self.assertEqual(out.call_args[0][0], '["a-b", "c"]')

    def test_pasta_apagada_sai(self):
        self.assertEqual(ls.stacks_from_paths([f"{self.root.as_posix()}/sumiu/stack.yml"], self.root), [])

    def test_matrix_e_secret(self):
        rows = ls.matrix(["a-b", "c"], self.root)
        self.assertEqual(rows[0], {"name": "a-b", "secret": "PORTAINER_WEBHOOK_A_B",
                                   "kind": "compose", "smoke_url": "https://a.example/healthz"})
        self.assertEqual(rows[1]["kind"], "swarm")

    def test_matrix_recusa_nome_estranho(self):
        with self.assertRaises(SystemExit):
            ls.matrix(["../x"], self.root)


if __name__ == "__main__":
    unittest.main(verbosity=1)
