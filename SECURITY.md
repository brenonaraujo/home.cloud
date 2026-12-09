# Segurança

## Como relatar um problema

Use o relato privado do GitHub: aba **Security** deste repositório →
**Report a vulnerability**. O relato fica visível só para quem mantém o
repositório.

Não abra issue pública, discussão ou PR para descrever um problema de
segurança. Também não ponha num relato público tokens, senhas, URLs de
webhook, endereços internos ou dados de outra pessoa.

Um bom relato traz:

- o que acontece e o que deveria acontecer;
- os passos para reproduzir (comando, rota ou tela);
- a versão (`vX.Y.Z` da release ou o commit) onde você viu;
- o impacto que você enxerga.

## O que esperar

- Confirmação de recebimento em até 7 dias.
- Uma primeira avaliação (aceito, precisa de mais dados ou fora de
  escopo) em até 30 dias.
- Aviso quando a correção sair, com crédito no texto da release se você
  quiser.

Este é um projeto pessoal, mantido no tempo livre. Os prazos acima são a
intenção, não um contrato. Não há programa de recompensa.

## Versões com correção

Só a última release `vX.Y.Z` recebe correção. Versões anteriores não
recebem backport.

## Escopo

Entra: o código deste repositório (`apps/`, `platform/`, `deploy/`,
`.github/`).

Não entra: os outros repositórios e produtos da casa, e instalações de
terceiros. Para uma instalação própria, ver
[docs/self-hosting.md](./docs/self-hosting.md).
