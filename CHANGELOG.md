# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [1.0.0] — 2026-12-05

Primeira versão do Insta Follow Manager, construída sobre a arquitetura do
[Insta DM Cleaner](https://github.com/elias-henrique/Insta-DM-Cleaner) e do Insta DM Sender: Shadow DOM, módulos ES
carregados por um `loader.js`, camada `instagram/` isolada, timers pelo service worker e progresso que sobrevive a
recargas. É um projeto independente: não altera nem depende das outras extensões.

### Adicionado
- Painel com seis telas: Início, Não seguem, Seguir de volta, Listas, Execução e Ajustes.
- Carregamento das listas de seguidores e seguindo, página por página, com pausa entre as páginas e continuação de
  onde parou.
- Listas selecionáveis de quem não segue você de volta e de quem você ainda não segue, com foto, `@usuário`, nome de
  exibição, situação, selos de privado e verificado, busca, filtros, **Selecionar todos**, **Desmarcar todos** e
  contador de selecionados. Desmarcados ficam salvos e nunca entram numa operação.
- Operações **Deixar de seguir quem não me segue**, **Seguir de volta quem me segue** e **Seguir todos os perfis
  disponíveis**, com confirmação que mostra quantos perfis, quantos ficam de fora e a duração estimada.
- Execução com selecionados, concluídos, pendentes, erros e pulados, barra de progresso, atividade atual, registro,
  **Pausar**, **Continuar**, **Cancelar**, tirar um perfil pendente, **Tentar erros de novo** e histórico.
- Popup com o resumo da operação, os mesmos controles e as ações das últimas 24 horas.
- Ritmo configurável: intervalo aleatório entre ações e limites por hora e por dia.
- Proteções: conferência da situação do perfil antes de cada ação, pausa imediata com aviso de limite, bloqueio de
  ação, verificação de segurança ou fim da sessão, detecção de ações aceitas e não aplicadas, pausa após três erros
  seguidos, confirmação por 24 horas depois de um aviso do Instagram, uma operação por vez e só com listas completas
  da conta aberta.
