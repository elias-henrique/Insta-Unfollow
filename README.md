<div align="center">
  <img src="assets/brand/logo.png" alt="Insta Follow Manager" width="120" />

  <h1>Insta Follow Manager</h1>

  <p>Extensão para Chrome e Brave que mostra quem não te segue de volta e quem você ainda não segue, e deixa de seguir ou segue de volta em massa, com controle total sobre cada perfil antes de qualquer ação.</p>

  <p>
    <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-4285F4?logo=googlechrome&logoColor=white" />
    <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES2022%20modules-F7DF1E?logo=javascript&logoColor=black" />
    <img alt="Sem dependências" src="https://img.shields.io/badge/runtime-zero%20depend%C3%AAncias-2ea44f" />
  </p>
</div>

---

> [!IMPORTANT]
> **Não existe API oficial para isso.** A plataforma oficial da Meta para o Instagram (Instagram API / Graph API)
> só informa o **número** de seguidores de contas profissionais. Ela não lista quem são os seguidores, não lista quem
> você segue e não tem como seguir ou deixar de seguir. Por isso a extensão trabalha **na sua própria sessão do
> Instagram Web**, com as mesmas chamadas que o site faz quando você abre a lista de seguidores ou clica em
> **Seguir** e **Seguindo**, um perfil por vez.
>
> Essas chamadas não são documentadas e podem mudar sem aviso. Os [Termos de Uso](https://help.instagram.com/581066165581870)
> do Instagram restringem automações: mantenha o ritmo lento. O uso é por sua conta e risco: a conta pode ser
> limitada ou bloqueada.

## Funcionalidades

**Início**
- Seguidores, seguindo, quem não segue você de volta e quem você ainda não segue, com a data da última atualização.
- As quatro operações: **Deixar de seguir quem não me segue**, **Seguir de volta quem me segue**, **Seguir todos os perfis disponíveis** e **Gerenciar e revisar listas de usuários**.

**Não seguem você** e **Seguir de volta**
- Cada perfil com foto, `@usuário`, nome de exibição, situação (*Não segue você*, *Você ainda não segue*, *Vocês se seguem*, *Solicitação enviada*), selo de privado e de verificado, link para o perfil e caixa de seleção.
- **Selecionar todos** e **Desmarcar todos**, que valem para o que aparece com a busca e o filtro.
- Contador de selecionados, busca por nome ou `@usuário` e filtros (selecionados, desmarcados, privados, verificados).
- **Não há lista de exceções**: você desmarca direto na lista quem quer manter, e quem está desmarcado nunca entra na operação. A seleção fica salva. Exemplo: 200 perfis não seguem você → você desmarca 15 → a operação age só nos outros 185.

**Seguir todos os perfis disponíveis**
- Segue de volta, direto do Início, todos os perfis selecionados em *Seguir de volta*, sem abrir a lista. Os desmarcados continuam de fora.

**Listas**
- Seguidores e seguindo carregados da sua conta página por página, com pausa entre as páginas. Se o carregamento parar, ele continua de onde parou.
- Resumo de mútuos, quem não segue você, quem você não segue e solicitações enviadas, com busca e filtros sobre todos os perfis.

**Execução**
- Revisão antes de começar: quantos perfis, quantos ficam de fora, duração estimada e idade das listas.
- Selecionados, concluídos, pendentes, erros e pulados, barra de progresso e o que está acontecendo agora (“Conferindo @fulano…”, “Próxima ação em 0:42”).
- **Pausar**, **Continuar** e **Cancelar**, no painel e no popup do ícone. Um perfil pendente pode ser tirado da operação.
- Registro de cada ação, histórico das operações e **Tentar erros de novo**.
- Continua sozinha depois de uma recarga da página.

## Instalação

1. Abra `chrome://extensions` (ou `brave://extensions`) e ative o **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação** e escolha a pasta **`extension/`**.
3. Fixe o ícone do Insta Follow Manager na barra de ferramentas.

## Como usar

1. Entre no <https://www.instagram.com> com a sua conta e clique no ícone da extensão, ou no botão flutuante no canto inferior direito. Arraste o botão flutuante para qualquer lugar da tela: ele fica onde você soltar, em todas as abas.
2. Em **Listas**, clique em **Carregar listas**. Com muitos seguidores isso leva alguns minutos.
3. Abra **Não seguem** ou **Seguir de volta**, revise a lista e desmarque quem você quer manter ou ignorar.
4. Em **Ajustes**, confira o ritmo. Os padrões são conservadores.
5. Clique em **Deixar de seguir N perfis** (ou **Seguir N perfis**), leia o resumo e confirme.
6. Acompanhe em **Execução**. Deixe a aba do Instagram aberta até terminar.

## Ritmo e limites

O Instagram não publica limites oficiais para seguir e deixar de seguir. Os padrões são conservadores e os campos
não aceitam valores fora das faixas abaixo. Seguir e deixar de seguir contam juntos.

| Ajuste | Padrão | Faixa permitida |
| --- | --- | --- |
| Intervalo entre ações | 30 a 60 s (aleatório) | 15 a 900 s |
| Limite por hora | 25 | 1 a 60 |
| Limite por dia (24 h corridas) | 120 | 1 a 200 |

Quando um limite é atingido, a operação espera a janela liberar e continua sozinha.

## Proteções

- **Conferência antes de cada ação**: a situação do perfil é lida de novo no Instagram logo antes de agir. Quem passou a te seguir, quem você já deixou de seguir, quem você já segue, solicitações já enviadas e quem deixou de seguir você são **pulados**. Nada é feito duas vezes, e nada é feito com base em uma lista velha.
- **Sinais de restrição pausam na hora**: “Aguarde alguns minutos” (HTTP 429), “Tente novamente mais tarde” (*feedback_required*), pedido de verificação (*checkpoint*) e fim da sessão. O perfil em que parou continua pendente.
- **Bloqueio silencioso**: se o Instagram aceitar duas ações seguidas sem aplicá-las, a operação pausa.
- **Três erros seguidos** (conexão, respostas inesperadas) pausam a operação.
- **24 horas de cautela**: depois de qualquer aviso do Instagram, começar ou continuar uma operação pede confirmação.
- **Nunca contorna proteções**: a extensão não tenta resolver CAPTCHA, verificação de segurança ou login. Isso fica com você, no Instagram.
- **Confirmação antes de toda operação em massa**, com o número de perfis e quantos ficam de fora.
- **Listas completas e da conta certa**: com uma lista incompleta, quem te segue pareceria não seguir, então nada começa até o carregamento terminar. A operação só age na conta que a iniciou.
- **Uma operação por vez**, executada por uma única aba. As listas não são recarregadas durante uma operação.

## Como funciona

```mermaid
flowchart LR
    A[Próximo perfil pendente] --> B{Limite por hora<br/>ou por dia?}
    B -- sim --> W[Espera a janela liberar] --> B
    B -- não --> C[Lê a situação atual<br/>do perfil no Instagram]
    C --> D{Ainda precisa?}
    D -- não --> P[Pula e atualiza as listas] --> A
    D -- sim --> E[Segue ou deixa de seguir]
    E --> F{Aviso de limite,<br/>verificação ou sessão?}
    F -- sim --> Z[Pausa e registra o aviso]
    F -- não --> G{A ação foi aplicada?}
    G -- não, 2 vezes --> Z
    G -- sim --> H[Salva o progresso<br/>e espera o intervalo] --> A
```

Tudo roda na aba do Instagram, com a sua sessão. Nada é enviado para outro servidor: listas, seleções e histórico
ficam no `chrome.storage` do seu navegador.

## Arquitetura

```
extension/                       ← pasta carregada no navegador
├── manifest.json
├── background/
│   └── service-worker.js        timers sem throttling, id da aba, repasse de comandos, contador no ícone
├── popup/                       resumo da operação, Pausar/Continuar/Cancelar e "Abrir painel"
├── shared/
│   ├── constants.js             chaves do storage e URLs
│   ├── messages.js              contrato de mensagens worker ⇄ popup ⇄ content script
│   ├── operation.js             modelo da operação (puro e serializável)
│   └── styles/                  tokens de design e componentes usados pelo painel e pelo popup
└── content/
    ├── loader.js                content script clássico que carrega os módulos (import dinâmico)
    ├── main.js                  composição: estado, painel, telas, listas e operações
    ├── core/                    infraestrutura: config, storage, runtime, logger, utils
    ├── instagram/
    │   └── api.js               tudo que depende do Instagram: listas, situação do perfil, seguir e deixar de
    │                            seguir, e a classificação das respostas (limite, bloqueio, verificação, sessão)
    ├── manager/                 regra de negócio
    │   ├── relations.js         quem segue quem, e as regras para pular ou confirmar uma ação
    │   ├── list-loader.js       carregamento das listas, página por página, retomável
    │   ├── runner.js            laço da operação, pausa, retomada, recarga e comandos
    │   ├── rate-limiter.js      janelas por hora e por dia, estimativa de duração
    │   ├── settings.js          ritmo e suas faixas
    │   └── run-control.js       parada e contagem regressiva
    ├── app/
    │   ├── stores.js            uma chave do chrome.storage por assunto
    │   └── state.js             estado da aplicação, sincronizado entre abas
    └── ui/
        ├── panel.html           marcação do painel (6 telas)
        ├── panel.css            estilos do painel (BEM)
        ├── panel.js             Shadow DOM, abas, janela de confirmação
        ├── launcher-drag.js     botão flutuante arrastável, com a posição salva
        ├── views/               uma classe por tela: início, listas selecionáveis, listas, execução, ajustes
        ├── person.js            linha de perfil: caixa, foto, @usuário, nome e situação
        ├── render.js            criação de elementos e listas em lotes
        └── texts.js             todos os textos da interface
assets/brand/                    logo original (fonte dos ícones)
```

### Decisões técnicas

| Decisão | Por quê |
| --- | --- |
| **Sessão do usuário, não API** | A API oficial não lista seguidores nem segue/deixa de seguir. As chamadas são as do próprio Instagram Web, com o ritmo e as proteções acima. |
| **Camada `instagram/` em um arquivo** | Quando o Instagram muda uma chamada, a correção fica em `api.js`. O resto da extensão não sabe como o Instagram responde. |
| **Conferência antes de cada ação** | Listas envelhecem: entre carregar e agir, alguém pode ter começado a te seguir. A situação lida na hora decide, e as listas salvas são atualizadas com ela. |
| **Desmarcar em vez de lista de exceções** | A seleção é guardada por lista (`igfmSelection`) como os perfis desmarcados. Quem aparece depois entra marcado; quem você desmarcou continua desmarcado. |
| **Status depois da ação** | O Instagram às vezes responde “ok” sem aplicar. A ação só conta como feita quando a situação devolvida confirma; duas seguidas sem efeito pausam a operação. |
| **Uma operação, uma aba** | O progresso fica no `chrome.storage` com número de revisão. Só a aba que executa altera a operação, e as outras (e o popup) repassam comandos para ela. |
| **Shadow DOM** no painel | O CSS do Instagram não afeta o painel, e o nosso não afeta o Instagram. |
| **ES modules via `import()` dinâmico** | Content scripts do MV3 não podem ser módulos. Um `loader.js` mínimo carrega o app modular. |
| **`sleep` pelo service worker** | O navegador desacelera os timers de abas em segundo plano; os do worker continuam normais. |
| **Zero dependências em runtime** | Nada de build: o que está em `extension/` é exatamente o que roda. |

## Desenvolvimento

A extensão não tem etapa de build: edite os arquivos em `extension/` e clique em **Recarregar** em `chrome://extensions`.

```bash
# lint e formatação (precisa de Node.js)
npm install
npm run lint
npm run format
```

## Autor

Feito por **Elias Henrique**.

<a href="https://www.linkedin.com/in/elias-henrique-silva-a1597a443/"><img alt="LinkedIn" src="https://img.shields.io/badge/LinkedIn-Elias%20Henrique-0A66C2?logo=linkedin&logoColor=white" /></a>

### Apoie o projeto

Se a extensão te ajudou, me manda um Pix 😄

```text
0df18c80-055f-4488-8b9b-8f1326c68240
```

## Aviso

Projeto pessoal, sem vínculo com o Instagram ou a Meta. Ele usa chamadas internas do Instagram Web, que podem mudar e
quebrar a extensão. Seguir e deixar de seguir em massa pode violar os Termos de Uso do Instagram e levar a limitações
ou ao bloqueio da conta. Use por sua conta e risco.
