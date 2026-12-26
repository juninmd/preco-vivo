# CI

[← README](../README.md)

Os workflows em `.github/workflows/` chamam os reusables de `juninmd/base-actions`, exceto `release.yml`:

| Workflow            | Quando roda                   | O que checa                                                                                                                                                                      |
| ------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validate.yml`      | PR e push na `main`           | Varredura de segredos, `bun install --frozen-lockfile`, `bun run lint` (informativo, não reprova), `bun run test` e auditoria de dependências (reusable `reusable-validate.yml`) |
| `security.yml`      | push na `main` e manual       | Varredura de segurança (reusable `reusable-security-scan.yml`)                                                                                                                   |
| `sast.yml`          | push na `main` e manual       | SAST do filesystem (reusable `reusable-sast.yml`)                                                                                                                                |
| `comments-scan.yml` | issues, PRs, reviews e manual | Varredura de segredos em issues, PRs e comentários (reusable `reusable-comments-scan.yml`)                                                                                       |
| `docker.yml`        | push na `main` e manual       | Build e push da imagem Docker (reusable `reusable-docker-build.yml`)                                                                                                             |
| `release.yml`       | push na `main` e manual       | Não checa: cria a tag de versão e a release no GitHub quando há commit `feat`, `fix` ou `perf` (workflow próprio)                                                                |

O CI não roda `bun run typecheck` (o raiz não tem script `build`). Rode `bun run lint`, `bun run typecheck` e `bun run test` localmente antes de abrir PR.
