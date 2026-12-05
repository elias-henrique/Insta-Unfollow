/** User-facing copy (pt-BR), kept in one place. */

const plural = (count, one, many) => `${count.toLocaleString("pt-BR")} ${count === 1 ? one : many}`;
const profiles = (count) => plural(count, "perfil", "perfis");
/** "1 deixado de seguir", "3 seguidos". */
const actedCount = (kind, count) =>
  kind === "unfollow" ? plural(count, "deixado de seguir", "deixados de seguir") : plural(count, "seguido", "seguidos");

const RESTRICTION_TEXT = Object.freeze({
  "rate-limited": "o Instagram pediu para esperar alguns minutos",
  "action-blocked": "o Instagram bloqueou a ação por um tempo (“Tente novamente mais tarde”)",
  checkpoint: "o Instagram pediu uma verificação de segurança",
  "login-required": "a sessão do Instagram terminou",
  "not-applied": "o Instagram não aplicou as últimas ações",
});

const ERROR_TEXT = Object.freeze({
  ...RESTRICTION_TEXT,
  "not-found": "o perfil não existe mais",
  network: "sem conexão com o Instagram",
  failed: "resposta inesperada do Instagram",
});

export const TEXT = Object.freeze({
  logCopied: "Log copiado para a área de transferência.",
  logCopyFailed: "Não consegui copiar o log.",

  // ───────── relationships ─────────
  relation: {
    mutual: "Vocês se seguem",
    notFollowingBack: "Não segue você",
    notFollowedBack: "Você ainda não segue",
    requested: "Solicitação enviada",
  },
  badgePrivate: "privado",
  verified: "Conta verificada",
  noDisplayName: "sem nome de exibição",
  openProfile: "Abrir o perfil no Instagram",
  selectProfile: (username) => `Selecionar @${username}`,

  // ───────── lists ─────────
  listName: { followers: "seguidores", following: "seguindo" },
  listsProblem: {
    loggedOut: "Entre na sua conta do Instagram nesta aba.",
    missing: "Carregue suas listas de seguidores e de quem você segue para começar.",
    otherAccount: "As listas salvas são de outra conta. Carregue as listas da conta que está aberta.",
    incomplete:
      "As listas estão incompletas. Termine o carregamento: com seguidores faltando, quem te segue pareceria não seguir.",
  },
  listsLoading: (name, count) => `Carregando ${name}… ${count.toLocaleString("pt-BR")} até agora`,
  listsLoaded: ({ notFollowingBack, notFollowedBack }) =>
    `Listas atualizadas: ${plural(notFollowingBack, "perfil não segue", "perfis não seguem")} você de volta e ` +
    `você ainda não segue ${profiles(notFollowedBack)} que te ${notFollowedBack === 1 ? "segue" : "seguem"}.`,
  listsStopped: "Carregamento interrompido. O que já veio foi salvo: clique em “Continuar carregando”.",
  listsRestricted: {
    "rate-limited":
      "O Instagram pediu para esperar antes de carregar mais perfis. O que já veio foi salvo; continue mais tarde.",
    "action-blocked":
      "O Instagram limitou a sua conta por um tempo. O que já veio foi salvo; espere algumas horas antes de continuar.",
    checkpoint:
      "O Instagram pediu uma verificação de segurança. Conclua a verificação no Instagram você mesmo e tente de novo mais tarde.",
    "login-required": "A sessão do Instagram terminou. Entre na sua conta e tente de novo.",
  },
  listsFailed: (message) => `Não consegui carregar a lista (${message}).`,
  listsBlockedByOperation: "Espere a operação terminar (ou cancele) para atualizar as listas.",
  loadButton: "Carregar listas",
  continueButton: "Continuar carregando",
  refreshButton: "↻ Atualizar listas",
  listsFreshness: (relative) => `Atualizadas ${relative}`,
  listsNotLoaded: "Listas ainda não carregadas",
  listsCount: (shown, total) =>
    shown === total ? profiles(total) : `${shown.toLocaleString("pt-BR")} de ${profiles(total)}`,
  listState: {
    complete: "completa",
    incomplete: "incompleta",
    otherAccount: "de outra conta",
    missing: "não carregada",
  },
  listsFilter: {
    all: "Todos",
    followers: "Seguidores",
    following: "Seguindo",
    notFollowingBack: "Não seguem você",
    notFollowedBack: "Você ainda não segue",
    mutual: "Mútuos",
    requested: "Solicitações enviadas",
  },
  listsEmpty: "Carregue as listas para ver seus seguidores e quem você segue.",

  // ───────── selectable lists ─────────
  candidates: {
    unfollow: {
      title: "Não seguem você de volta",
      description: "Perfis que você segue e que não te seguem. Desmarque quem você quer continuar seguindo.",
      empty: "Todo mundo que você segue te segue de volta. 🎉",
      startButton: (count) => (count ? `Deixar de seguir ${profiles(count)}` : "Deixar de seguir"),
    },
    followBack: {
      title: "Seguir de volta",
      description: "Perfis que seguem você e que você ainda não segue. Desmarque quem você não quer seguir.",
      empty: "Você já segue todo mundo que te segue. 🎉",
      startButton: (count) => (count ? `Seguir ${profiles(count)}` : "Seguir"),
    },
  },
  selectionCount: (selected, total) =>
    `${selected.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} selecionados`,
  filteredCount: (count) => ` · ${count.toLocaleString("pt-BR")} no filtro`,
  selectionScopeHint: "Selecionar e desmarcar valem para os perfis que aparecem com a busca e o filtro atuais.",
  operationBanner: "Há uma operação em andamento. Acompanhe e controle em Execução.",
  startHint:
    "Antes de cada ação, a situação do perfil é conferida de novo no Instagram. Se mudou, ele é pulado.",
  emptyFilter: "Nenhum perfil com esse filtro.",
  showMore: (count) => `Mostrar mais (${count.toLocaleString("pt-BR")} restantes)`,

  // ───────── dashboard ─────────
  noOperation: "Nenhuma operação em andamento",
  noOperationHint: "Escolha uma das operações abaixo, revise a seleção e inicie.",
  opDetail: {
    notReady: "Carregue as listas primeiro",
    unfollow: (total, selected) =>
      total ? `${profiles(total)} · ${plural(selected, "selecionado", "selecionados")}` : "Ninguém para deixar de seguir",
    followBack: (total, selected) =>
      total ? `${profiles(total)} · ${plural(selected, "selecionado", "selecionados")}` : "Ninguém para seguir de volta",
    followAll: (selected) => {
      if (!selected) return "Ninguém para seguir de volta";
      if (selected === 1) return "Segue de volta o perfil selecionado, sem abrir a lista";
      return `Segue de volta os ${profiles(selected)} selecionados, sem abrir a lista`;
    },
    lists: (counts) =>
      `${plural(counts.followers, "seguidor", "seguidores")} · ${counts.following.toLocaleString("pt-BR")} seguindo`,
  },

  // ───────── starting an operation ─────────
  operationAlreadyActive: "Já existe uma operação em andamento. Pause, continue ou cancele ela em Execução.",
  waitForLists: "Espere o carregamento das listas terminar.",
  nothingSelected: "Nenhum perfil selecionado.",
  kindLabel: { unfollow: "Deixar de seguir", follow: "Seguir" },
  operationName: (kind, date) => `${kind === "unfollow" ? "Deixar de seguir" : "Seguir de volta"} · ${date}`,
  retryName: (name) => `${name.replace(/( \(erros\))+$/, "")} (erros)`,
  confirmStart: (kind, { count, ignored, duration, freshness, stale, quick }) => {
    const unfollow = kind === "unfollow";
    const lines = [
      `Um perfil por vez, com intervalo aleatório e limites por hora e por dia (cerca de ${duration}).`,
      ignored
        ? `${plural(ignored, "perfil desmarcado fica", "perfis desmarcados ficam")} de fora.`
        : "Todos os perfis da lista estão selecionados.",
      "Antes de cada ação, a situação é conferida de novo no Instagram: quem não precisa mais é pulado.",
      stale
        ? `⚠ As listas foram atualizadas ${freshness}. Perfis novos só aparecem depois de atualizar.`
        : `Listas atualizadas ${freshness}.`,
    ];
    if (unfollow) lines.push("Perfis privados: para voltar a seguir, você terá que pedir de novo.");
    else lines.push("Perfis privados recebem uma solicitação para seguir.");
    lines.push(
      "Você pode pausar ou cancelar a qualquer momento. A operação pausa sozinha se o Instagram mostrar um aviso de limite ou pedir verificação.",
    );
    let title = unfollow ? `Deixar de seguir ${profiles(count)}?` : `Seguir ${profiles(count)}?`;
    if (quick && !unfollow) {
      title = count === 1 ? "Seguir de volta o perfil disponível?" : `Seguir de volta todos os ${profiles(count)} disponíveis?`;
    }
    return {
      title,
      body: lines.join("\n\n"),
      confirmLabel: unfollow ? "Deixar de seguir" : "Seguir",
      danger: unfollow,
    };
  },
  confirmAfterBlock: (when, reason) => ({
    title: "O Instagram limitou sua conta há pouco",
    body:
      `${RESTRICTION_TEXT[reason] ? `Último aviso (${when}): ${RESTRICTION_TEXT[reason]}.` : `Último aviso: ${when}.`}\n\n` +
      "Continuar agora pode levar a um bloqueio mais longo. O recomendado é esperar 24 horas.",
    confirmLabel: "Continuar mesmo assim",
    cancelLabel: "Esperar",
    danger: true,
  }),
  confirmRetry: (kind, count) => ({
    title: "Tentar de novo os erros?",
    body:
      `${profiles(count)} ${count === 1 ? "vai ser conferido" : "vão ser conferidos"} de novo e, se ainda fizer sentido, ` +
      `${kind === "unfollow" ? "você deixa de seguir" : "você segue"}.`,
    confirmLabel: "Tentar de novo",
  }),
  confirmCancel: {
    title: "Cancelar a operação?",
    body: "Os perfis que ainda não foram processados ficam como estão. O que já foi feito não é desfeito.",
    confirmLabel: "Cancelar operação",
    cancelLabel: "Voltar",
    danger: true,
  },
  started: (kind, count) => `${kind === "unfollow" ? "Deixando de seguir" : "Seguindo"} ${profiles(count)}.`,

  // ───────── running ─────────
  status: { running: "Em andamento", paused: "Pausada", done: "Concluída", cancelled: "Cancelada" },
  targetStatus: {
    pending: "pendente",
    done: "concluído",
    skipped: "pulado",
    failed: "erro",
    removed: "tirado da operação",
    cancelled: "cancelado",
  },
  result: { unfollowed: "deixou de seguir", followed: "seguindo agora", requested: "solicitação enviada" },
  phase: {
    starting: "Preparando…",
    verifying: (username) => `Conferindo @${username} no Instagram…`,
    acting: {
      unfollow: (username) => `Deixando de seguir @${username}…`,
      follow: (username) => `Seguindo @${username}…`,
    },
    interval: (clock) => `Próxima ação em ${clock}`,
    hourly: (clock) => `Limite por hora atingido. Continua em ${clock}.`,
    daily: (clock) => `Limite diário atingido. Continua em ${clock}.`,
  },
  skipReason: {
    followsYou: "passou a seguir você",
    notFollowing: "você já não segue",
    alreadyFollowing: "você já segue",
    alreadyRequested: "solicitação já enviada",
    noLongerFollows: "deixou de seguir você",
    blocked: "perfil bloqueado por você",
  },
  notApplied: "o Instagram aceitou o pedido, mas não aplicou",
  errorText: (error) => {
    const known = ERROR_TEXT[error?.code];
    if (!known) return error?.message ?? ERROR_TEXT.failed;
    return error.code === "failed" && error.message ? `${known} (${error.message})` : known;
  },
  restrictionPause: {
    "rate-limited":
      "O Instagram pediu para esperar (“Aguarde alguns minutos”). A operação foi pausada para proteger a conta: espere algumas horas antes de continuar.",
    "action-blocked":
      "O Instagram bloqueou esta ação por um tempo (“Tente novamente mais tarde”). A operação foi pausada: espere pelo menos 24 horas antes de continuar.",
    checkpoint:
      "O Instagram pediu uma verificação de segurança. A operação foi pausada. Abra o Instagram, conclua a verificação você mesmo e espere antes de continuar: a extensão não tenta passar por verificações.",
    "login-required": "A sessão do Instagram terminou. Entre na sua conta de novo e clique em Continuar.",
    "not-applied":
      "O Instagram aceitou os pedidos, mas não aplicou as últimas ações: sinal de bloqueio temporário. A operação foi pausada: espere algumas horas antes de continuar.",
  },
  tooManyErrors: "Vários erros seguidos: a operação foi pausada. Confira sua conexão e o Instagram, e clique em Continuar.",
  unexpectedError: (message) => `Erro inesperado (${message}). A operação foi pausada.`,
  accountChanged: "A conta aberta no Instagram não é a que iniciou a operação. Volte para essa conta para continuar.",
  tabClosedPause: "A aba que executava a operação foi fechada.",
  stalePause: "A operação ficou parada por muito tempo.",
  runningElsewhere: "Esta operação está sendo executada em outra aba do Instagram.",
  pausedByUser: "Pausada por você.",
  paused: "Operação pausada.",
  resumed: "Continuando a operação.",
  resumeCountdown: (seconds, done) =>
    `A página recarregou. Continuando em ${seconds} s… (${plural(done, "ação concluída", "ações concluídas")} até agora)`,
  finished: (kind, { done, skipped, failed }) =>
    `Operação concluída: ${actedCount(kind, done)}, ` +
    `${plural(skipped, "pulado", "pulados")}, ${plural(failed, "erro", "erros")}.`,
  cancelled: ({ done }) => `Operação cancelada (${plural(done, "ação concluída", "ações concluídas")}).`,

  // ───────── operation log ─────────
  logStarted: (kind, count, ignored) =>
    `Início: ${kind === "unfollow" ? "deixar de seguir" : "seguir"} ${profiles(count)}` +
    (ignored ? ` (${plural(ignored, "desmarcado ignorado", "desmarcados ignorados")})` : "") +
    ".",
  logDone: {
    unfollowed: (username) => `Deixou de seguir @${username}.`,
    followed: (username) => `Seguindo @${username}.`,
    requested: (username) => `Solicitação para seguir enviada a @${username} (perfil privado).`,
  },
  logSkipped: (username, reason) => `@${username} pulado: ${reason}.`,
  logFailed: (username, reason) => `Erro em @${username}: ${reason}.`,
  logRestricted: (username, reason) => `Parou em @${username}: ${reason}.`,
  logRemoved: (username) => `@${username} foi tirado da operação.`,
  logResumed: "Operação retomada.",
  logCancelled: "Operação cancelada.",
  emptyLog: "Nada registrado ainda.",
  removeFromOperation: "Tirar da operação",

  // ───────── history ─────────
  historyEmpty: "As operações concluídas ou canceladas aparecem aqui.",
  historyStats: (kind, { done, failed, skipped }) =>
    actedCount(kind, done) +
    (skipped ? ` · ${plural(skipped, "pulado", "pulados")}` : "") +
    (failed ? ` · ${plural(failed, "erro", "erros")}` : ""),
  confirmClearHistory: {
    title: "Limpar o histórico?",
    body: "A lista de operações anteriores é apagada. Nada muda na sua conta.",
    confirmLabel: "Limpar",
    danger: true,
  },

  // ───────── settings ─────────
  settingsHint: (rules) =>
    `Intervalo de ${rules.MIN_DELAY_S} a ${rules.MAX_DELAY_S} s, até ${rules.MAX_HOURLY_LIMIT} ações por hora e ` +
    `${rules.MAX_DAILY_LIMIT} por dia (seguir e deixar de seguir contam juntos). O Instagram não publica limites ` +
    "oficiais: ritmos mais lentos reduzem o risco de bloqueio.",
  speed: (perHour) => `até ${plural(perHour, "ação", "ações")} por hora`,
  quota: (count, limit) => `${count.toLocaleString("pt-BR")} de ${limit.toLocaleString("pt-BR")}`,
  confirmClearData: {
    title: "Apagar os dados salvos?",
    body:
      "As listas de seguidores e seguindo, as seleções e o histórico são apagados deste navegador. " +
      "Nada muda na sua conta do Instagram. O ritmo e os limites continuam.",
    confirmLabel: "Apagar",
    danger: true,
  },
  dataCleared: "Dados apagados.",
  clearDataBlocked: "Espere a operação terminar (ou cancele) para apagar os dados.",
});
