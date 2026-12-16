#!/usr/bin/env python3
"""Testes da decisão de prioridade do conector (prioridade.decide)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from prioridade import Cfg, Conn, decide  # noqa: E402

CFG = Cfg(settle_s=30, start_timeout_s=120, cooldown_s=600, failback_s=300)
A, B, C = "c_1", "c_2", "c_3"


def conns(a, b, c):
    """Cada um: (nó ok, réplicas, segundos rodando)."""
    return [Conn(n, i + 1, *v) for i, (n, v) in enumerate(zip((A, B, C), (a, b, c)))]


class Normal(unittest.TestCase):
    def test_primeiro_assentado_desliga_os_outros(self):
        # logo depois de um deploy os três sobem (padrão do stack.yml)
        want = decide(conns((True, 1, 40), (True, 1, 40), (True, 1, 40)), 1000, {}, CFG)
        self.assertEqual(want, {B: 0, C: 0})

    def test_estado_normal_nao_muda_nada(self):
        want = decide(conns((True, 1, 9000), (True, 0, 0), (True, 0, 0)), 1000, {}, CFG)
        self.assertEqual(want, {})

    def test_primeiro_subindo_ninguem_e_desligado(self):
        want = decide(conns((True, 1, 5), (True, 1, 40), (True, 1, 40)), 1000, {}, CFG)
        self.assertEqual(want, {})


class Falha(unittest.TestCase):
    def test_no_do_primeiro_cai_liga_todos_os_outros(self):
        want = decide(conns((False, 1, 0), (True, 0, 0), (True, 0, 0)), 1000, {}, CFG)
        self.assertEqual(want, {B: 1, C: 1})

    def test_depois_fica_so_o_segundo(self):
        want = decide(conns((False, 1, 0), (True, 1, 35), (True, 1, 35)), 1000, {}, CFG)
        self.assertEqual(want, {A: 0, C: 0})

    def test_segundo_tambem_fora_fica_o_terceiro(self):
        want = decide(conns((False, 0, 0), (False, 1, 0), (True, 1, 35)), 1000, {}, CFG)
        self.assertEqual(want, {B: 0})

    def test_conector_do_primeiro_reiniciando_liga_reservas(self):
        # nó bem, mas o conector caiu e voltou agora: sem ninguém assentado
        want = decide(conns((True, 1, 2), (True, 0, 0), (True, 0, 0)), 1000, {}, CFG)
        self.assertEqual(want, {B: 1, C: 1})

    def test_nenhum_no_de_pe_nao_mexe(self):
        want = decide(conns((False, 1, 0), (False, 0, 0), (False, 0, 0)), 1000, {}, CFG)
        self.assertEqual(want, {})


class Volta(unittest.TestCase):
    def test_no_voltou_ha_pouco_espera(self):
        mem = {}
        decide(conns((False, 0, 0), (True, 1, 900), (True, 0, 0)), 1000, mem, CFG)
        want = decide(conns((True, 0, 0), (True, 1, 910), (True, 0, 0)), 1010, mem, CFG)
        self.assertEqual(want, {})
        want = decide(conns((True, 0, 0), (True, 1, 1100), (True, 0, 0)), 1200, mem, CFG)
        self.assertEqual(want, {})

    def test_no_estavel_religa_o_primeiro_sem_desligar_o_atual(self):
        mem = {}
        decide(conns((True, 0, 0), (True, 1, 900), (True, 0, 0)), 1000, mem, CFG)
        want = decide(conns((True, 0, 0), (True, 1, 1200), (True, 0, 0)), 1300, mem, CFG)
        self.assertEqual(want, {A: 1})
        # subindo: o atual continua
        want = decide(conns((True, 1, 10), (True, 1, 1210), (True, 0, 0)), 1310, mem, CFG)
        self.assertEqual(want, {})
        # assentou: só então o atual sai
        want = decide(conns((True, 1, 31), (True, 1, 1231), (True, 0, 0)), 1331, mem, CFG)
        self.assertEqual(want, {B: 0})

    def test_no_some_e_volta_a_contagem_recomeca(self):
        mem = {}
        decide(conns((True, 0, 0), (True, 1, 900), (True, 0, 0)), 1000, mem, CFG)
        decide(conns((False, 0, 0), (True, 1, 1100), (True, 0, 0)), 1200, mem, CFG)
        want = decide(conns((True, 0, 0), (True, 1, 1250), (True, 0, 0)), 1350, mem, CFG)
        self.assertEqual(want, {})

    def test_primeiro_ja_pedido_nao_espera(self):
        # réplica já pedida (deploy acabou de repor): deixa assentar
        want = decide(conns((True, 1, 10), (True, 1, 900), (True, 0, 0)), 1000, {}, CFG)
        self.assertEqual(want, {})
        want = decide(conns((True, 1, 31), (True, 1, 921), (True, 0, 0)), 1021, {}, CFG)
        self.assertEqual(want, {B: 0})


class NaoAssenta(unittest.TestCase):
    def test_alvo_que_nao_assenta_e_pulado_e_o_atual_fica(self):
        mem = {A: {"ok_since": 0}}
        steps = []
        for now in (1000, 1060, 1119, 1120, 1125):
            steps.append(decide(conns((True, 1, 0), (True, 1, now), (True, 0, 0)), now, mem, CFG))
        self.assertEqual(steps, [{}, {}, {}, {}, {A: 0}])
        self.assertGreater(mem[A]["burned_until"], 1125)

    def test_pulado_volta_a_ser_tentado_depois_do_prazo(self):
        mem = {A: {"ok_since": 0, "burned_until": 1500}}
        want = decide(conns((True, 0, 0), (True, 1, 900), (True, 0, 0)), 1400, mem, CFG)
        self.assertEqual(want, {})
        want = decide(conns((True, 0, 0), (True, 1, 1100), (True, 0, 0)), 1600, mem, CFG)
        self.assertEqual(want, {A: 1})

    def test_assentou_limpa_o_pulo(self):
        mem = {A: {"ok_since": 0, "burned_until": 9999}}
        decide(conns((True, 1, 40), (True, 1, 900), (True, 0, 0)), 1000, mem, CFG)
        self.assertNotIn("burned_until", mem[A])


class Manutencao(unittest.TestCase):
    def test_no_em_manutencao_sai_sem_queda(self):
        # manutenção = nó "não ok", mas o conector dele segue rodando
        mem = {}
        want = decide(conns((False, 1, 0), (True, 0, 0), (True, 0, 0)), 1000, mem, CFG)
        self.assertEqual(want, {B: 1, C: 1})
        # o do nó em manutenção só sai quando outro assentou
        want = decide(conns((False, 1, 0), (True, 1, 10), (True, 1, 10)), 1010, mem, CFG)
        self.assertEqual(want, {})
        want = decide(conns((False, 1, 0), (True, 1, 31), (True, 1, 31)), 1031, mem, CFG)
        self.assertEqual(want, {A: 0, C: 0})


if __name__ == "__main__":
    unittest.main()
