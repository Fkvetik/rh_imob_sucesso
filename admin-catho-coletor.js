const SUPABASE_URL = "https://lrejfhsomfxyaoshmpzz.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxyZWpmaHNvbWZ4eWFvc2htcHp6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYxMTQxNzIsImV4cCI6MjEwMTY5MDE3Mn0.FfdMC8jJaWGTUxDVIh5TVcXrRBIWAaMXX6HZNLIQ28Y";

const $ = (id) => document.getElementById(id);
let ADMIN_PASS = sessionStorage.getItem("catho_admin_pass") || "";

async function rpc(name, body) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": SUPABASE_ANON_KEY,
      "Authorization": "Bearer " + SUPABASE_ANON_KEY
    },
    body: JSON.stringify(body || {})
  });
  const data = await r.json().catch(() => ({ ok:false, error:"Resposta inválida" }));
  if (!r.ok) throw new Error(data?.message || data?.error || ("HTTP " + r.status));
  return data;
}

function showApp() {
  $("loginCard").classList.add("hide");
  $("appArea").classList.remove("hide");
  loadUsuarios();
  iniciarPollingStatusColeta();
  loadAdmins();
  loadAuditLog();
  loadLogsExtensao();
  loadContasPlataforma().then(() => { loadUsuariosPlataforma(); renderWhoInfo(); loadChips(); loadRede(); }); // chips depois das contas: nomes das empresas
  loadContratos();
  // Banco de Corretores CRECI é só da RH IMOB: admin de empresa não vê a aba.
  const superAdmin = !(CURRENT_ADMIN && CURRENT_ADMIN.conta_id_plataforma);
  document.querySelector('[data-tab="tabCreci"]')?.classList.toggle("hide", !superAdmin);
  if (superAdmin) {
    loadContasRhi().then(() => { loadUsuariosRhi(); });
    loadCidadesExportarContatos();
  }
  loadUsuariosEnriquecimento();
  document.getElementById("cardContatosSite")?.classList.toggle("hide", !superAdmin);
  if (superAdmin) loadContatosSite();
  document.getElementById("cardIndicacoes")?.classList.toggle("hide", !superAdmin);
  if (superAdmin) loadIndicacoes();
  document.getElementById("tabBtnLinks")?.classList.toggle("hide", !superAdmin);
  if (superAdmin) loadLinks();
}

// ===== Indicações de negócio (SQL INDICA_1) =====
// Comissão = valor do contrato × %. O corretor vê a etapa e a comissão no painel dele.
const IND_ETAPAS = [["NOVA", "🆕 Nova"], ["REUNIAO", "🗓 Reunião"], ["CONTRATO", "✍️ Contrato"], ["PAGO", "✅ Comissão paga"], ["PERDIDA", "✖ Não fechou"]];
const IND_PRODUTOS = [["", "—"], ["FERRAMENTA", "Ferramenta (25%)"], ["ASSISTENTES", "Assistentes (15%)"]];
let IND_CACHE = [];
const reais = v => "R$ " + Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
async function loadIndicacoes() {
  const tbody = $("listaIndicacoes");
  if (!tbody) return;
  try {
    const r = await rpc("rpc_admin_indicacoes", { p_admin_password: ADMIN_PASS });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    IND_CACHE = r.itens || [];
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="9"><small>' + (/rpc_admin_indicacoes|function|404/i.test(e.message) ? "Falta rodar o SQL INDICA_1 no Supabase do Coletor." : esc(e.message)) + "</small></td></tr>";
    return;
  }
  const soma = etapa => IND_CACHE.filter(i => i.etapa === etapa).reduce((t, i) => t + Number(i.comissao || 0), 0);
  const novas = IND_CACHE.filter(i => i.etapa === "NOVA").length;
  $("indResumo").innerHTML = IND_CACHE.length
    ? '<b>' + IND_CACHE.length + '</b> indicação(ões)' + (novas ? ' · <b style="color:#b45309">' + novas + ' nova(s)</b>' : "") +
      ' · comissão a pagar: <b>' + reais(soma("CONTRATO")) + '</b> · já paga: <b style="color:#1a7a3d">' + reais(soma("PAGO")) + "</b>"
    : "";
  const opc = (lista, v) => lista.map(([k, t]) => '<option value="' + k + '"' + (k === (v || "") ? " selected" : "") + ">" + t + "</option>").join("");
  tbody.innerHTML = IND_CACHE.length ? IND_CACHE.map(i => '<tr data-ind="' + i.id + '">' +
    "<td><small>" + new Date(i.criado_em).toLocaleDateString("pt-BR") + "</small></td>" +
    "<td><b>" + esc(i.corretor) + "</b><br><small>" + esc(i.corretor_cidade || "") + '</small><br><button type="button" class="ghost" data-ind-wa="corretor" style="font-size:11px;padding:3px 7px">💬 Corretor</button></td>' +
    "<td><b>" + esc(i.nome) + "</b>" + (i.empresa ? "<br>" + esc(i.empresa) : "") + "<br><small>" + esc(foneBonito(i.whatsapp)) + (i.plano ? " · " + esc(i.plano) : "") + '</small><br><button type="button" class="ghost" data-ind-wa="lead" style="font-size:11px;padding:3px 7px">💬 Empresa</button></td>' +
    '<td><select data-ind-etapa style="min-width:130px">' + opc(IND_ETAPAS, i.etapa) + "</select></td>" +
    '<td><select data-ind-produto style="min-width:140px">' + opc(IND_PRODUTOS, i.produto) + "</select></td>" +
    '<td><input data-ind-valor type="number" min="0" step="0.01" style="width:110px" placeholder="0,00" value="' + (i.valor != null ? i.valor : "") + '"></td>' +
    '<td><input data-ind-pct type="number" min="0" max="100" step="0.5" style="width:70px" value="' + (i.pct != null ? i.pct : "") + '"></td>' +
    '<td data-ind-com style="white-space:nowrap;font-weight:700">' + (i.comissao != null ? reais(i.comissao) : "—") + "</td>" +
    '<td><input data-ind-obs type="text" placeholder="Observação" style="width:140px" value="' + esc(i.obs || "") + '"><br><button type="button" data-ind-salvar style="font-size:12px;margin-top:4px">💾 Salvar</button></td>' +
    "</tr>").join("") : '<tr><td colspan="9"><small>Nenhuma indicação ainda. Elas aparecem aqui quando uma empresa preenche o formulário do link de um corretor.</small></td></tr>';

  tbody.querySelectorAll("tr[data-ind]").forEach(tr => {
    const i = IND_CACHE.find(x => String(x.id) === tr.dataset.ind); if (!i) return;
    const q = sel => tr.querySelector(sel);
    const conta = () => {
      const v = parseFloat(q("[data-ind-valor]").value), p = parseFloat(q("[data-ind-pct]").value);
      q("[data-ind-com]").textContent = isNaN(v) || isNaN(p) ? "—" : reais(Math.round(v * p) / 100);
    };
    q("[data-ind-produto]").addEventListener("change", e => {
      const pct = { FERRAMENTA: 25, ASSISTENTES: 15 }[e.target.value];
      if (pct != null) q("[data-ind-pct]").value = pct;
      conta();
    });
    q("[data-ind-valor]").addEventListener("input", conta);
    q("[data-ind-pct]").addEventListener("input", conta);
    tr.querySelectorAll("[data-ind-wa]").forEach(b => b.addEventListener("click", async () => {
      const lead = b.dataset.indWa === "lead";
      const pn = s => String(s || "").trim().split(/\s+/)[0];
      const texto = lead
        ? "Olá, " + pn(i.nome) + "! Aqui é da RH IMOB. Recebemos o seu contato pela indicação de " + pn(i.corretor) + ". Podemos marcar uma conversa rápida para você conhecer as soluções?"
        : "Oi, " + pn(i.corretor) + "! Aqui é da RH IMOB. Chegou a indicação de " + i.nome + (i.empresa ? " (" + i.empresa + ")" : "") + " pelo seu link. Vamos marcar a reunião juntos?";
      const r = await abrirWhatsAppExt(lead ? i.whatsapp : i.corretor_tel, texto);
      if (!r.ok && r.aviso) alert(r.aviso);
    }));
    q("[data-ind-salvar]").addEventListener("click", async e => {
      const b = e.target, num = v => v === "" ? null : Number(v);
      b.disabled = true;
      try {
        const x = await rpc("rpc_admin_indicacao_salvar", { p_admin_password: ADMIN_PASS, p_id: i.id,
          p_etapa: q("[data-ind-etapa]").value, p_produto: q("[data-ind-produto]").value || null,
          p_valor: num(q("[data-ind-valor]").value), p_pct: num(q("[data-ind-pct]").value), p_obs: q("[data-ind-obs]").value });
        if (!x || !x.ok) throw new Error((x && x.error) || "não salvou");
        loadIndicacoes();
      } catch (err) { alert("❌ " + err.message); b.disabled = false; }
    });
  });
}

// ===== Contatos do site (SQL CONFIG_1) =====
// O site lê estes valores por /api/site-config; o que está escrito nas
// páginas vira só o reserva.
const CONTATOS_SITE = [
  ["wa_vagas", "WhatsApp de vagas", "Quem procura vaga: páginas de carreira, vagas, Grupo Kaza, Vitacon"],
  ["wa_leiloes", "WhatsApp de leilões", "Quem quer comprar: páginas de leilão"],
  ["wa_empresas", "WhatsApp para empresas", "Planos, plataformas, extensão e banco de corretores"],
  ["wa_rede", "WhatsApp da Rede de Parceiros", "Página da Rede de Parceiros e guia do painel"],
  ["wa_parceria", "WhatsApp \"quero meu site\"", "Botão nos sites dos corretores e das construtoras"],
  ["email", "E-mail de contato", "Rodapés e política de privacidade"]
];
function foneBonito(n) {
  const d = String(n || "").replace(/\D/g, "").replace(/^55/, "");
  return d.length >= 10 ? "(" + d.slice(0, 2) + ") " + d.slice(2, d.length - 4) + "-" + d.slice(-4) : String(n || "");
}
async function loadContatosSite() {
  const box = $("csCampos");
  if (!box) return;
  let c = {};
  try {
    const r = await rpc("rpc_site_config", {});
    if (!r.ok) throw new Error(r.error || "erro");
    c = r.config || {};
  } catch (e) {
    box.innerHTML = '<small style="color:#b45309">Rode o SQL CONFIG_1 no Supabase Coletor para editar os contatos por aqui.</small>';
    $("btnSalvarContatosSite").disabled = true;
    return;
  }
  $("btnSalvarContatosSite").disabled = false;
  box.innerHTML = CONTATOS_SITE.map(([k, rot, dica]) => `<div>
      <label style="margin:0">${esc(rot)}</label>
      <input data-cs="${k}" type="text" value="${esc(k === "email" ? (c[k] || "") : foneBonito(c[k]))}" placeholder="${k === "email" ? "contato@rhimob.com.br" : "(11) 99999-9999"}">
      <small style="color:#888">${esc(dica)}</small>
    </div>`).join("");
}
$("btnSalvarContatosSite")?.addEventListener("click", async () => {
  const msg = $("csMsg");
  const valores = {};
  document.querySelectorAll("[data-cs]").forEach(i => { valores[i.dataset.cs] = i.value.trim(); });
  msg.textContent = "Salvando…";
  try {
    const r = await rpc("rpc_admin_site_config_salvar", { p_admin_password: ADMIN_PASS, p_valores: valores });
    if (!r.ok) throw new Error(r.error || "não salvou");
    msg.textContent = "✅ Salvo. O site inteiro passa a usar os novos contatos em até 10 minutos.";
    loadContatosSite();
  } catch (e) {
    msg.textContent = "❌ " + e.message;
  }
});

// ===== Log de auditoria (Fase 12) =====
async function loadAuditLog() {
  const tbody = $("listaAudit");
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6"><small>Carregando...</small></td></tr>';
  const loginFiltro = $("filtroLoginAudit").value.trim() || null;
  try {
    const resp = await rpc("rpc_admin_lead_events", { p_admin_password: ADMIN_PASS, p_limit: 100, p_login_filtro: loginFiltro });
    if (!resp.ok) { tbody.innerHTML = `<tr><td colspan="6">❌ ${esc(resp.error)}</td></tr>`; return; }
    const eventos = resp.eventos || [];
    if (!eventos.length) { tbody.innerHTML = '<tr><td colspan="6"><small>Nenhum evento registrado ainda.</small></td></tr>'; return; }
    tbody.innerHTML = eventos.map(e => `
      <tr>
        <td><small>${esc(new Date(e.criado_em).toLocaleString('pt-BR'))}</small></td>
        <td>${esc(e.login)}</td>
        <td>${esc(e.lead_nome || ('#' + e.lead_id))}</td>
        <td>${esc(e.tipo)}</td>
        <td><small>${esc(e.status_anterior || '—')} → ${esc(e.status_novo || '—')}</small></td>
        <td><small>${esc(e.detalhe || '')}</small></td>
      </tr>
    `).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6">❌ ${esc(e.message)}</td></tr>`;
  }
}

$("btnAtualizarAudit")?.addEventListener("click", loadAuditLog);

async function limparAuditLog() {
  const dias = parseInt($("diasLimparAudit")?.value, 10) || 90;
  if (!confirm(`Apagar todos os eventos de auditoria com mais de ${dias} dia(s)? Não dá pra desfazer.`)) return;
  const msg = $("limparAuditMsg");
  msg.textContent = "Apagando...";
  try {
    const resp = await rpc("rpc_admin_limpar_auditoria", { p_admin_password: ADMIN_PASS, p_dias: dias });
    if (!resp.ok) { msg.textContent = "❌ " + resp.error; return; }
    msg.textContent = `✅ ${resp.apagados} registro(s) apagado(s).`;
    loadAuditLog();
  } catch (e) {
    msg.textContent = "❌ " + e.message;
  }
}
$("btnLimparAudit")?.addEventListener("click", limparAuditLog);

// ===== Log remoto da extensão (warn/error, projeto RHI) =====
let LOGS_EXTENSAO_CACHE = [];

async function apiLogsExtensao(login, nivel) {
  const params = new URLSearchParams({ token: ADMIN_PASS, limite: "300" });
  if (login) params.set("login", login);
  if (nivel) params.set("nivel", nivel);
  const r = await fetch("/api/logs-extensao?" + params.toString());
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.message || "Falha ao carregar logs da extensão");
  return data;
}

async function loadLogsExtensao() {
  const tbody = $("listaLogsExtensao");
  const msg = $("logsExtensaoMsg");
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6"><small>Carregando...</small></td></tr>';
  const login = $("filtroLoginLogs")?.value.trim() || null;
  const nivel = $("filtroNivelLogs")?.value || null;
  try {
    const resp = await apiLogsExtensao(login, nivel);
    LOGS_EXTENSAO_CACHE = resp.logs || [];
    if (!LOGS_EXTENSAO_CACHE.length) {
      tbody.innerHTML = '<tr><td colspan="6"><small>Nenhum warn/error registrado nos últimos 7 dias.</small></td></tr>';
      msg.textContent = "";
      return;
    }
    tbody.innerHTML = LOGS_EXTENSAO_CACHE.map(l => `
      <tr>
        <td><small>${esc(new Date(l.criado_em).toLocaleString('pt-BR'))}</small></td>
        <td>${esc(l.login || '—')}</td>
        <td>${l.nivel === 'error' ? '🔴' : '🟡'} ${esc(l.nivel)}</td>
        <td>${esc(l.mensagem)}</td>
        <td><small>${esc(l.detalhe || '')}</small></td>
        <td><small>${esc(l.versao || '')}</small></td>
      </tr>
    `).join('');
    msg.textContent = LOGS_EXTENSAO_CACHE.length + " registro(s).";
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6">❌ ${esc(e.message)}</td></tr>`;
  }
}

function copiarLogsExtensao() {
  if (!LOGS_EXTENSAO_CACHE.length) return;
  const texto = LOGS_EXTENSAO_CACHE.map(l =>
    `[${new Date(l.criado_em).toLocaleString('pt-BR')}] ${l.login || '—'} ${l.nivel.toUpperCase()} — ${l.mensagem}${l.detalhe ? ' | ' + l.detalhe : ''}`
  ).join('\n');
  navigator.clipboard.writeText(texto).then(() => {
    $("logsExtensaoMsg").textContent = "📋 Copiado (" + LOGS_EXTENSAO_CACHE.length + " linha(s)).";
  }).catch(() => {
    $("logsExtensaoMsg").textContent = "❌ Não consegui copiar automaticamente — selecione manualmente.";
  });
}

$("btnAtualizarLogs")?.addEventListener("click", loadLogsExtensao);
$("btnCopiarLogs")?.addEventListener("click", copiarLogsExtensao);

// ===== Contas da Plataforma (Novos Talentos) =====
// Lidas via /api/contas (server-side, service_role), autenticado com a
// MESMA senha de admin já usada pra entrar neste painel — não existe mais
// um segundo token separado que precisasse ser pedido/guardado à parte.
let CONTAS_CACHE = [];

async function apiContas(payload) {
  const login = (CURRENT_ADMIN && CURRENT_ADMIN.login) || "";
  const url = "/api/contas?token=" + encodeURIComponent(ADMIN_PASS) + "&login=" + encodeURIComponent(login);
  const opts = payload
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
    : undefined;
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.message || "Falha na API de contas");
  return data;
}

async function loadContasPlataforma() {
  const sel = $("fContaPlataforma");
  const msg = $("contasMsg");
  if (!sel) return;

  try {
    const data = await apiContas(null);
    CONTAS_CACHE = data.contas || [];
    sel.innerHTML = '<option value="">— sem vínculo —</option>' +
      CONTAS_CACHE.map(c => `<option value="${esc(c.conta_id)}">${esc(c.nome_conta || c.conta_id)}</option>`).join("");
    // Fase 10.4: mesma lista de empresas também alimenta o formulário de Admin
    // (define se o admin fica restrito a uma empresa ou é super-admin).
    const selAdm = $("admConta");
    if (selAdm) {
      selAdm.innerHTML = '<option value="">— nenhuma (super-admin, vê e gerencia todas as empresas) —</option>' +
        CONTAS_CACHE.map(c => `<option value="${esc(c.conta_id)}">${esc(c.nome_conta || c.conta_id)}</option>`).join("");
    }
    msg.textContent = CONTAS_CACHE.length + " conta(s) carregada(s).";
    renderContas();
  } catch (e) {
    msg.textContent = "❌ " + e.message;
  }
}

function renderContas() {
  const tbody = $("listaContas");
  if (!tbody) return;
  if (!CONTAS_CACHE.length) {
    tbody.innerHTML = '<tr><td colspan="7"><small>Nenhuma conta carregada.</small></td></tr>';
    return;
  }
  tbody.innerHTML = CONTAS_CACHE.map(c => {
    const consumido = c.consumidos ?? 0; // nome do campo vem de /api/contas
    const limite = c.limite_total ?? 0;
    const perto = limite && consumido / limite >= 0.8;
    return `
    <tr>
      <td>${esc(c.nome_conta || c.conta_id)}<br><small style="color:#999">${esc(c.conta_id)}</small></td>
      <td><span class="badge ${c.status === 'ATIVA' ? '' : 'bloqueado'}">${esc(c.status || '-')}</span></td>
      <td>${celulaValidadeConta(c, 'nt')}</td>
      <td${perto ? ' style="color:#c2410c;font-weight:700"' : ''}>${consumido}${limite ? ' / ' + limite : ''}</td>
      <td><input class="limTotal" data-conta="${esc(c.conta_id)}" type="number" min="0" value="${limite}" style="width:90px;margin:0"></td>
      <td><input class="limUser" data-conta="${esc(c.conta_id)}" type="number" min="0" value="${c.limite_por_usuario ?? 0}" style="width:90px;margin:0"></td>
      <td style="white-space:nowrap">
        <button class="salvarLimBtn" data-conta="${esc(c.conta_id)}" style="padding:4px 8px;font-size:11px">Salvar</button>
        <button class="${c.status === 'ATIVA' ? 'danger' : 'secondary'} statusContaBtn" data-conta="${esc(c.conta_id)}" data-status="${esc(c.status||'')}" data-nome="${esc(c.nome_conta||c.conta_id)}" style="padding:4px 8px;font-size:11px">${c.status === 'ATIVA' ? 'Desativar' : 'Ativar'}</button>
        <button class="danger excluirContaBtn" data-conta="${esc(c.conta_id)}" data-nome="${esc(c.nome_conta||c.conta_id)}" style="padding:4px 8px;font-size:11px">🗑 Excluir</button>
      </td>
    </tr>`;
  }).join("");

  tbody.querySelectorAll(".validadeContaBtn").forEach(btn => {
    btn.addEventListener("click", () => editarValidadeConta(btn.dataset.tipo, btn.dataset.conta, btn.dataset.modo));
  });
  renderAvisosValidade();

  tbody.querySelectorAll(".salvarLimBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const conta = btn.dataset.conta;
      const total = tbody.querySelector(`.limTotal[data-conta="${CSS.escape(conta)}"]`).value;
      const porUser = tbody.querySelector(`.limUser[data-conta="${CSS.escape(conta)}"]`).value;
      btn.disabled = true;
      $("contasEditMsg").textContent = "Salvando...";
      try {
        await apiContas({ acao: "editar_conta", conta_id: conta, limite_total: total, limite_por_usuario: porUser });
        $("contasEditMsg").textContent = "✅ Limite atualizado para " + conta;
        await loadContasPlataforma();
      } catch (e) {
        $("contasEditMsg").textContent = "❌ " + e.message;
      } finally {
        btn.disabled = false;
      }
    });
  });

  // "Desativar" é o caminho seguro (reversível, preserva histórico). "Excluir"
  // é definitivo — usar só pra empresa que cancelou/venceu e não vai renovar.
  tbody.querySelectorAll(".excluirContaBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const nome = btn.dataset.nome;
      if (!confirm(`Excluir definitivamente "${nome}"?\n\nRemove a empresa e os usuários/logins vinculados a ela. Não dá pra desfazer. Use só se ela cancelou ou não vai renovar — senão prefira "Desativar".`)) return;
      btn.disabled = true;
      try {
        await apiContas({ acao: "excluir_conta", conta_id: btn.dataset.conta });
        await loadContasPlataforma();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".statusContaBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const vaiDesativar = btn.dataset.status === "ATIVA";
      const msg = vaiDesativar
        ? `Desativar "${btn.dataset.nome}"?\n\nOs usuários dela deixam de conseguir abrir o pool. Nada é apagado — o histórico de consumo continua, e dá pra reativar depois.`
        : `Reativar "${btn.dataset.nome}"?`;
      if (!confirm(msg)) return;
      btn.disabled = true;
      try {
        await apiContas({ acao: "editar_conta", conta_id: btn.dataset.conta, status: vaiDesativar ? "INATIVA" : "ATIVA" });
        await loadContasPlataforma();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });
}

$("btnRefreshContas")?.addEventListener("click", loadContasPlataforma);

// ===== Usuários da plataforma (CRUD completo, sem sair deste painel) =====
let USUARIOS_PLAT_CACHE = [];

function preencherSelectContas(sel, valorAtual) {
  if (!sel) return;
  sel.innerHTML = '<option value="">— escolha —</option>' +
    CONTAS_CACHE.map(c => `<option value="${esc(c.conta_id)}">${esc(c.nome_conta || c.conta_id)}</option>`).join("");
  if (valorAtual) sel.value = valorAtual;
}

async function loadUsuariosPlataforma() {
  const tbody = $("listaUsuariosPlataforma");
  if (!tbody) return;
  try {
    const data = await apiContas(null);
    CONTAS_CACHE = data.contas || CONTAS_CACHE;
    USUARIOS_PLAT_CACHE = data.usuarios || [];
    preencherSelectContas($("puConta"), $("puConta")?.value);
    renderUsuariosPlataforma();
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6"><small>❌ ${esc(e.message)}</small></td></tr>`;
  }
}

function nomeDaConta(contaId) {
  const c = CONTAS_CACHE.find(x => x.conta_id === contaId);
  return c ? (c.nome_conta || c.conta_id) : (contaId || "—");
}

function renderUsuariosPlataforma() {
  const tbody = $("listaUsuariosPlataforma");
  if (!tbody) return;
  if (!USUARIOS_PLAT_CACHE.length) {
    tbody.innerHTML = '<tr><td colspan="6"><small>Nenhum usuário cadastrado na plataforma ainda.</small></td></tr>';
    return;
  }
  tbody.innerHTML = USUARIOS_PLAT_CACHE.map(u => {
    const ativo = String(u.status || "").toUpperCase() === "ATIVO";
    return `
    <tr>
      <td>${esc(u.nome || "—")}</td>
      <td><small>${esc(u.email_login || "—")}</small></td>
      <td><small>${esc(nomeDaConta(u.conta_id))}</small></td>
      <td><small>${esc(u.perfil || "—")}</small></td>
      <td><span class="badge ${ativo ? "" : "bloqueado"}">${ativo ? "Ativo" : "Inativo"}</span></td>
      <td style="white-space:nowrap">
        <button data-id="${esc(u.usuario_id)}" class="ghost puEditBtn" style="padding:4px 8px;font-size:11px">Editar</button>
        <button data-id="${esc(u.usuario_id)}" data-ativo="${ativo}" class="${ativo ? "danger" : "secondary"} puToggleBtn" style="padding:4px 8px;font-size:11px">${ativo ? "Desativar" : "Ativar"}</button>
        <button data-id="${esc(u.usuario_id)}" data-senha="${esc(u.senha_temporaria || "")}" class="ghost puVerSenhaBtn" style="padding:4px 8px;font-size:11px">Ver senha</button>
        <button data-id="${esc(u.usuario_id)}" class="ghost puSenhaBtn" style="padding:4px 8px;font-size:11px">Redefinir senha</button>
        <button data-id="${esc(u.usuario_id)}" data-nome="${esc(u.nome || u.email_login || "")}" class="danger puExcluirBtn" style="padding:4px 8px;font-size:11px">Excluir</button>
      </td>
    </tr>`;
  }).join("");

  tbody.querySelectorAll(".puExcluirBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Excluir "${btn.dataset.nome}" da plataforma?\n\nIsso apaga o login e o vínculo com a empresa. O histórico de contatos já consumidos por essa pessoa continua registrado.\n\nSe ela também é operadora da extensão, desvincule o acesso no cadastro dela depois.`)) return;
      btn.disabled = true;
      try {
        await apiContas({ acao: "excluir_usuario", usuario_id: btn.dataset.id });
        await loadUsuariosPlataforma();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".puEditBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      const u = USUARIOS_PLAT_CACHE.find(x => String(x.usuario_id) === btn.dataset.id);
      if (!u) return;
      $("puUsuarioId").value = u.usuario_id;
      $("puNome").value = u.nome || "";
      $("puEmail").value = u.email_login || "";
      $("puEmail").disabled = true; // e-mail é o login no Auth — não muda por aqui
      preencherSelectContas($("puConta"), u.conta_id);
      $("puConta").disabled = true;  // trocar de empresa exige recriar o vínculo
      $("puPerfil").value = u.perfil || "OPERADOR";
      $("puStatus").value = String(u.status || "ATIVO").toUpperCase();
      $("puSenha").value = "";
      $("puSenhaLabel").textContent = "Senha (deixe em branco pra manter)";
      $("puMsg").textContent = "Editando: " + (u.nome || u.email_login);
      $("puNome").scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });

  tbody.querySelectorAll(".puToggleBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const novoStatus = btn.dataset.ativo === "true" ? "INATIVO" : "ATIVO";
      if (!confirm(`Mudar status para ${novoStatus}?`)) return;
      btn.disabled = true;
      try {
        await apiContas({ acao: "alterar_status_usuario", usuario_id: btn.dataset.id, status: novoStatus });
        await loadUsuariosPlataforma();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".puVerSenhaBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      const senha = btn.dataset.senha;
      if (senha) {
        alert("🔑 Senha atual salva: " + senha);
      } else {
        alert("⚠️ Essa conta não tem senha salva como referência (foi criada antes desse recurso existir, ou por fora do painel).\n\nUse \"Redefinir senha\" pra definir uma nova — a partir daí ela já fica visível aqui.");
      }
    });
  });

  tbody.querySelectorAll(".puSenhaBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const nova = prompt("Nova senha (mínimo 6 caracteres):", Math.random().toString(36).slice(2, 10) + "A1");
      if (!nova) return;
      if (nova.length < 6) { alert("Senha muito curta."); return; }
      try {
        await apiContas({ acao: "resetar_senha_usuario", usuario_id: btn.dataset.id, senha: nova });
        alert("✅ Senha redefinida: " + nova + "\n\nSe este usuário também é operador da extensão, atualize o campo \"Senha da plataforma\" no cadastro dele — senão o acesso automático ao pool para de funcionar.");
        loadUsuariosPlataforma();
      } catch (e) {
        alert("❌ " + e.message);
      }
    });
  });
}

$("btnGerarSenhaPu")?.addEventListener("click", () => {
  $("puSenha").value = Math.random().toString(36).slice(2, 10) + "A1";
});

$("btnLimparUsuarioPlataforma")?.addEventListener("click", () => {
  $("puUsuarioId").value = "";
  $("puNome").value = "";
  $("puEmail").value = "";
  $("puEmail").disabled = false;
  $("puConta").disabled = false;
  preencherSelectContas($("puConta"), "");
  $("puPerfil").value = "OPERADOR";
  $("puStatus").value = "ATIVO";
  $("puSenha").value = "";
  $("puSenhaLabel").textContent = "Senha inicial";
  $("puMsg").textContent = "";
});

$("btnSalvarUsuarioPlataforma")?.addEventListener("click", async () => {
  const id = $("puUsuarioId").value;
  const nome = $("puNome").value.trim();
  const email = $("puEmail").value.trim().toLowerCase();
  const conta = $("puConta").value;
  const perfil = $("puPerfil").value;
  const status = $("puStatus").value;
  const senha = $("puSenha").value.trim();
  const msg = $("puMsg");

  if (!nome) { msg.textContent = "❌ Informe o nome."; return; }

  msg.textContent = "Salvando...";
  try {
    if (id) {
      await apiContas({ acao: "editar_usuario", usuario_id: id, nome, perfil, status });
      if (senha) {
        if (senha.length < 6) { msg.textContent = "❌ Senha deve ter ao menos 6 caracteres."; return; }
        await apiContas({ acao: "resetar_senha_usuario", usuario_id: id, senha });
      }
      msg.textContent = "✅ Usuário atualizado.";
    } else {
      if (!conta) { msg.textContent = "❌ Escolha a empresa."; return; }
      if (!email) { msg.textContent = "❌ Informe o e-mail."; return; }
      if (senha.length < 6) { msg.textContent = "❌ Senha deve ter ao menos 6 caracteres."; return; }
      await apiContas({ acao: "criar_usuario", conta_id: conta, nome, email_login: email, senha, perfil });
      if (status !== "ATIVO") {
        await loadUsuariosPlataforma();
        const novo = USUARIOS_PLAT_CACHE.find(u => (u.email_login || "").toLowerCase() === email);
        if (novo) await apiContas({ acao: "alterar_status_usuario", usuario_id: novo.usuario_id, status });
      }
      msg.textContent = "✅ Usuário criado. Senha: " + senha;
    }
    $("btnLimparUsuarioPlataforma").click();
    await loadUsuariosPlataforma();
  } catch (e) {
    msg.textContent = "❌ " + e.message;
  }
});

$("btnRefreshUsuariosPlataforma")?.addEventListener("click", loadUsuariosPlataforma);

// ===== Banco de Corretores CRECI (projeto RHI) — mesmo padrão do bloco
// acima (Novos Talentos), só que chamando /api/contas-rhi. Mais simples:
// esse projeto não tem conceito de "plano" nem produto_codigo (é dedicado
// só a isso), e o CRUD de conta/usuário é mais enxuto por causa disso.
let CONTAS_RHI_CACHE = [];
let USUARIOS_RHI_CACHE = [];

async function apiContasRhi(payload) {
  const url = "/api/contas-rhi?token=" + encodeURIComponent(ADMIN_PASS);
  const opts = payload
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
    : undefined;
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.message || "Falha na API de contas do Corretores CRECI");
  return data;
}

// ===== Exportar contatos (CSV Google Contatos) por cidade/ano — usa as
// mesmas tabelas de filtro (lead_filtros_cidade/_ano) que a Plataforma de
// Corretores já mantém atualizadas, então não recalcula nada aqui.
async function loadCidadesExportarContatos() {
  const select = $("ecCidade");
  if (!select) return;
  try {
    const url = "/api/exportar-contatos-rhi?token=" + encodeURIComponent(ADMIN_PASS) + "&acao=cidades";
    const r = await fetch(url);
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok) throw new Error(data?.message || "Falha ao carregar cidades");
    const cidades = data.cidades || [];
    select.innerHTML = cidades.length
      ? cidades.map(c => `<option value="${esc(c.cidade)}">${esc(c.cidade)} (${c.total})</option>`).join('')
      : '<option value="">Nenhuma cidade encontrada</option>';
    if (cidades.length) loadAnosExportarContatos(cidades[0].cidade);
  } catch (e) {
    select.innerHTML = `<option value="">❌ ${esc(e.message)}</option>`;
  }
}

async function loadAnosExportarContatos(cidade) {
  const select = $("ecAno");
  if (!select || !cidade) return;
  select.innerHTML = '<option value="">Todos</option>';
  try {
    const url = "/api/exportar-contatos-rhi?token=" + encodeURIComponent(ADMIN_PASS) + "&acao=anos&cidade=" + encodeURIComponent(cidade);
    const r = await fetch(url);
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok) throw new Error(data?.message || "Falha ao carregar anos");
    (data.anos || []).forEach(a => {
      const opt = document.createElement('option');
      opt.value = a.ano_inscricao;
      opt.textContent = `${a.ano_inscricao} (${a.total})`;
      select.appendChild(opt);
    });
  } catch (e) {
    // silencioso — o filtro de ano é opcional, não trava o resto da tela
  }
}

$("ecCidade")?.addEventListener("change", (e) => loadAnosExportarContatos(e.target.value));

$("btnGerarContatosRhi")?.addEventListener("click", () => {
  const cidade = $("ecCidade").value;
  const ano = $("ecAno").value;
  const msgEl = $("exportarContatosMsg");
  if (!cidade) { if (msgEl) msgEl.textContent = "⚠️ Escolha uma cidade."; return; }
  if (msgEl) msgEl.textContent = "Gerando... o download começa em instantes.";
  const url = "/api/exportar-contatos-rhi?token=" + encodeURIComponent(ADMIN_PASS) +
    "&acao=exportar&cidade=" + encodeURIComponent(cidade) +
    (ano ? "&ano=" + encodeURIComponent(ano) : "");
  window.location.href = url;
});

async function loadContasRhi() {
  const tbody = $("listaContasRhi");
  if (!tbody) return;
  try {
    const data = await apiContasRhi(null);
    CONTAS_RHI_CACHE = data.contas || [];
    USUARIOS_RHI_CACHE = data.usuarios || CONTAS_RHI_CACHE.usuarios || [];
    renderContasRhi();
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="5"><small>❌ ${esc(e.message)}</small></td></tr>`;
  }
}

function renderContasRhi() {
  const tbody = $("listaContasRhi");
  if (!tbody) return;
  if (!CONTAS_RHI_CACHE.length) {
    tbody.innerHTML = '<tr><td colspan="6"><small>Nenhuma empresa cadastrada ainda.</small></td></tr>';
    return;
  }
  tbody.innerHTML = CONTAS_RHI_CACHE.map(c => {
    const consumido = c.consumidos ?? 0;
    const limite = c.limite_leads ?? 0;
    const perto = limite && consumido / limite >= 0.8;
    const ativa = String(c.status || "").toUpperCase() === "ATIVA";
    return `
    <tr>
      <td>${esc(c.nome_empresa || c.id)}<br><small style="color:#999">${esc(c.id)}</small></td>
      <td><span class="badge ${ativa ? '' : 'bloqueado'}">${esc(c.status || '-')}</span></td>
      <td>${celulaValidadeConta(c, 'rhi')}</td>
      <td${perto ? ' style="color:#c2410c;font-weight:700"' : ''}>${consumido}${limite ? ' / ' + limite : ''}</td>
      <td><input class="limLeadsRhi" data-conta="${esc(c.id)}" type="number" min="0" value="${limite}" style="width:100px;margin:0"></td>
      <td style="white-space:nowrap">
        <button class="salvarLimRhiBtn" data-conta="${esc(c.id)}" style="padding:4px 8px;font-size:11px">Salvar</button>
        <button class="${ativa ? 'danger' : 'secondary'} statusContaRhiBtn" data-conta="${esc(c.id)}" data-status="${esc(c.status||'')}" data-nome="${esc(c.nome_empresa||c.id)}" style="padding:4px 8px;font-size:11px">${ativa ? 'Desativar' : 'Ativar'}</button>
        <button class="danger excluirContaRhiBtn" data-conta="${esc(c.id)}" data-nome="${esc(c.nome_empresa||c.id)}" style="padding:4px 8px;font-size:11px">🗑 Excluir</button>
      </td>
    </tr>`;
  }).join("");

  tbody.querySelectorAll(".validadeContaBtn").forEach(btn => {
    btn.addEventListener("click", () => editarValidadeConta(btn.dataset.tipo, btn.dataset.conta, btn.dataset.modo));
  });
  renderAvisosValidade();

  tbody.querySelectorAll(".salvarLimRhiBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const conta = btn.dataset.conta;
      const limite = tbody.querySelector(`.limLeadsRhi[data-conta="${CSS.escape(conta)}"]`).value;
      btn.disabled = true;
      $("contasRhiEditMsg").textContent = "Salvando...";
      try {
        await apiContasRhi({ acao: "editar_conta", conta_id: conta, limite_leads: limite });
        $("contasRhiEditMsg").textContent = "✅ Limite atualizado.";
        await loadContasRhi();
      } catch (e) {
        $("contasRhiEditMsg").textContent = "❌ " + e.message;
      } finally {
        btn.disabled = false;
      }
    });
  });

  // "Desativar" é o caminho seguro (reversível). "Excluir" é definitivo —
  // para empresa com quem não se trabalha mais.
  tbody.querySelectorAll(".excluirContaRhiBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const nome = btn.dataset.nome;
      if (!confirm(`Excluir definitivamente "${nome}" do Banco de Corretores CRECI?\n\nRemove a empresa e os usuários/logins dela. Não dá pra desfazer. Se pode voltar a trabalhar com ela, prefira "Desativar".`)) return;
      btn.disabled = true;
      try {
        try {
          await apiContasRhi({ acao: "excluir_conta", conta_id: btn.dataset.conta });
        } catch (e) {
          const m = String(e.message).match(/^TEM_HISTORICO:(\d+)/);
          if (!m) throw e;
          if (!confirm(`"${nome}" já liberou ${m[1]} contato(s). Para excluir, esse histórico de consumo também é apagado.\n\nExcluir mesmo assim?`)) { btn.disabled = false; return; }
          await apiContasRhi({ acao: "excluir_conta", conta_id: btn.dataset.conta, apagar_historico: true });
        }
        await loadContasRhi();
        loadUsuariosRhi();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".statusContaRhiBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const vaiDesativar = btn.dataset.status === "ATIVA";
      const msg = vaiDesativar
        ? `Desativar "${btn.dataset.nome}"?\n\nOs usuários dela deixam de conseguir liberar corretores. Nada é apagado — dá pra reativar depois.`
        : `Reativar "${btn.dataset.nome}"?`;
      if (!confirm(msg)) return;
      btn.disabled = true;
      try {
        await apiContasRhi({ acao: "editar_conta", conta_id: btn.dataset.conta, status: vaiDesativar ? "INATIVA" : "ATIVA" });
        await loadContasRhi();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });
}

$("btnRefreshContasRhi")?.addEventListener("click", loadContasRhi);

$("btnNovaEmpresaRhi")?.addEventListener("click", () => {
  $("formNovaEmpresaRhi").classList.toggle("hide");
});
$("btnCancelarEmpresaRhi")?.addEventListener("click", () => {
  $("formNovaEmpresaRhi").classList.add("hide");
  $("novaEmpresaRhiMsg").textContent = "";
});
$("btnSalvarEmpresaRhi")?.addEventListener("click", async () => {
  const nome = $("rncNome").value.trim();
  if (!nome) { $("novaEmpresaRhiMsg").textContent = "❌ Informe o nome da empresa."; return; }
  $("novaEmpresaRhiMsg").textContent = "Criando...";
  try {
    await apiContasRhi({
      acao: "criar_conta",
      nome_empresa: nome,
      telefone: $("rncTelefone").value.trim(),
      limite_leads: $("rncLimLeads").value,
      usuarios_contratados: $("rncUsuarios").value,
      ...validadeInicial($("rncValidade").value),
      status: "ATIVA"
    });
    $("novaEmpresaRhiMsg").textContent = "✅ Empresa criada.";
    $("rncNome").value = "";
    await loadContasRhi();
  } catch (e) {
    $("novaEmpresaRhiMsg").textContent = "❌ " + e.message;
  }
});

function preencherSelectContasRhi(sel, valorAtual) {
  if (!sel) return;
  sel.innerHTML = '<option value="">— escolha —</option>' +
    CONTAS_RHI_CACHE.map(c => `<option value="${esc(c.id)}">${esc(c.nome_empresa || c.id)}</option>`).join("");
  if (valorAtual) sel.value = valorAtual;
}

async function loadUsuariosRhi() {
  const tbody = $("listaUsuariosRhi");
  if (!tbody) return;
  try {
    const data = await apiContasRhi(null);
    CONTAS_RHI_CACHE = data.contas || CONTAS_RHI_CACHE;
    USUARIOS_RHI_CACHE = data.usuarios || [];
    preencherSelectContasRhi($("ruConta"), $("ruConta")?.value);
    renderUsuariosRhi();
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6"><small>❌ ${esc(e.message)}</small></td></tr>`;
  }
}

function nomeDaContaRhi(contaId) {
  const c = CONTAS_RHI_CACHE.find(x => x.id === contaId);
  return c ? (c.nome_empresa || c.id) : (contaId || "—");
}

function renderUsuariosRhi() {
  const tbody = $("listaUsuariosRhi");
  if (!tbody) return;
  if (!USUARIOS_RHI_CACHE.length) {
    tbody.innerHTML = '<tr><td colspan="6"><small>Nenhum usuário cadastrado ainda.</small></td></tr>';
    return;
  }
  tbody.innerHTML = USUARIOS_RHI_CACHE.map(u => {
    const ativo = String(u.status || "").toUpperCase() === "ATIVO";
    return `
    <tr>
      <td>${esc(u.nome || "—")}</td>
      <td><small>${esc(u.email || "—")}</small></td>
      <td><small>${esc(nomeDaContaRhi(u.conta_id))}</small></td>
      <td><small>${esc(u.perfil || "—")}</small></td>
      <td><span class="badge ${ativo ? "" : "bloqueado"}">${ativo ? "Ativo" : "Inativo"}</span></td>
      <td style="white-space:nowrap">
        <button data-id="${esc(u.id)}" class="ghost ruEditBtn" style="padding:4px 8px;font-size:11px">Editar</button>
        <button data-id="${esc(u.id)}" data-ativo="${ativo}" class="${ativo ? "danger" : "secondary"} ruToggleBtn" style="padding:4px 8px;font-size:11px">${ativo ? "Desativar" : "Ativar"}</button>
        <button data-id="${esc(u.id)}" class="ghost ruSenhaBtn" style="padding:4px 8px;font-size:11px">Senha</button>
        <button data-id="${esc(u.id)}" data-nome="${esc(u.nome || u.email || "")}" class="danger ruExcluirBtn" style="padding:4px 8px;font-size:11px">Excluir</button>
      </td>
    </tr>`;
  }).join("");

  tbody.querySelectorAll(".ruExcluirBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Excluir "${btn.dataset.nome}" do Banco de Corretores CRECI?\n\nIsso apaga o login e o vínculo com a empresa.`)) return;
      btn.disabled = true;
      try {
        await apiContasRhi({ acao: "excluir_usuario", usuario_id: btn.dataset.id });
        await loadUsuariosRhi();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".ruEditBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      const u = USUARIOS_RHI_CACHE.find(x => String(x.id) === btn.dataset.id);
      if (!u) return;
      $("ruUsuarioId").value = u.id;
      $("ruNome").value = u.nome || "";
      $("ruEmail").value = u.email || "";
      $("ruEmail").disabled = true; // e-mail é o login no Auth — não muda por aqui
      preencherSelectContasRhi($("ruConta"), u.conta_id);
      $("ruConta").disabled = true; // trocar de empresa exige recriar o vínculo
      $("ruPerfil").value = u.perfil || "OPERADOR";
      $("ruStatus").value = String(u.status || "ATIVO").toUpperCase();
      $("ruSenha").value = "";
      $("ruSenhaLabel").textContent = "Senha (deixe em branco pra manter)";
      $("ruMsg").textContent = "Editando: " + (u.nome || u.email);
      $("ruNome").scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });

  tbody.querySelectorAll(".ruToggleBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const novoStatus = btn.dataset.ativo === "true" ? "INATIVO" : "ATIVO";
      if (!confirm(`Mudar status para ${novoStatus}?`)) return;
      btn.disabled = true;
      try {
        await apiContasRhi({ acao: "alterar_status_usuario", usuario_id: btn.dataset.id, status: novoStatus });
        await loadUsuariosRhi();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".ruSenhaBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const nova = prompt("Nova senha (mínimo 6 caracteres):", Math.random().toString(36).slice(2, 10) + "A1");
      if (!nova) return;
      if (nova.length < 6) { alert("Senha muito curta."); return; }
      try {
        await apiContasRhi({ acao: "resetar_senha_usuario", usuario_id: btn.dataset.id, senha: nova });
        alert("✅ Senha redefinida: " + nova + "\n\nSe essa pessoa também é operadora da extensão, atualize o campo \"Senha do banco de Corretores CRECI\" no cadastro dela, mais abaixo.");
      } catch (e) {
        alert("❌ " + e.message);
      }
    });
  });
}

$("btnGerarSenhaRu")?.addEventListener("click", () => {
  $("ruSenha").value = Math.random().toString(36).slice(2, 10) + "A1";
});

$("btnLimparUsuarioRhi")?.addEventListener("click", () => {
  $("ruUsuarioId").value = "";
  $("ruNome").value = "";
  $("ruEmail").value = "";
  $("ruEmail").disabled = false;
  $("ruConta").disabled = false;
  preencherSelectContasRhi($("ruConta"), "");
  $("ruPerfil").value = "OPERADOR";
  $("ruStatus").value = "ATIVO";
  $("ruSenha").value = "";
  $("ruSenhaLabel").textContent = "Senha inicial";
  $("ruMsg").textContent = "";
});

$("btnSalvarUsuarioRhi")?.addEventListener("click", async () => {
  const id = $("ruUsuarioId").value;
  const nome = $("ruNome").value.trim();
  const email = $("ruEmail").value.trim().toLowerCase();
  const conta = $("ruConta").value;
  const perfil = $("ruPerfil").value;
  const status = $("ruStatus").value;
  const senha = $("ruSenha").value.trim();
  const msg = $("ruMsg");

  if (!nome) { msg.textContent = "❌ Informe o nome."; return; }

  msg.textContent = "Salvando...";
  try {
    if (id) {
      await apiContasRhi({ acao: "editar_usuario", usuario_id: id, nome, perfil, status });
      if (senha) {
        if (senha.length < 6) { msg.textContent = "❌ Senha deve ter ao menos 6 caracteres."; return; }
        await apiContasRhi({ acao: "resetar_senha_usuario", usuario_id: id, senha });
      }
      msg.textContent = "✅ Usuário atualizado.";
    } else {
      if (!conta) { msg.textContent = "❌ Escolha a empresa."; return; }
      if (!email) { msg.textContent = "❌ Informe o e-mail."; return; }
      if (senha.length < 6) { msg.textContent = "❌ Senha deve ter ao menos 6 caracteres."; return; }
      await apiContasRhi({ acao: "criar_usuario", conta_id: conta, nome, email, senha, perfil });
      if (status !== "ATIVO") {
        await loadUsuariosRhi();
        const novo = USUARIOS_RHI_CACHE.find(u => (u.email || "").toLowerCase() === email);
        if (novo) await apiContasRhi({ acao: "alterar_status_usuario", usuario_id: novo.id, status });
      }
      msg.textContent = "✅ Usuário criado. Senha: " + senha;
    }
    $("btnLimparUsuarioRhi").click();
    await loadUsuariosRhi();
  } catch (e) {
    msg.textContent = "❌ " + e.message;
  }
});

$("btnRefreshUsuariosRhi")?.addEventListener("click", loadUsuariosRhi);

// ===== Nova empresa (conta na plataforma) =====
$("btnNovaEmpresa")?.addEventListener("click", () => {
  $("formNovaEmpresa").classList.toggle("hide");
});
$("btnCancelarEmpresa")?.addEventListener("click", () => {
  $("formNovaEmpresa").classList.add("hide");
  $("novaEmpresaMsg").textContent = "";
});
$("btnSalvarEmpresa")?.addEventListener("click", async () => {
  const nome = $("ncNome").value.trim();
  if (!nome) { $("novaEmpresaMsg").textContent = "❌ Informe o nome da empresa."; return; }
  $("novaEmpresaMsg").textContent = "Criando...";
  try {
    await apiContas({
      acao: "criar_conta",
      nome_conta: nome,
      plano_tipo: $("ncPlano").value,
      modo_integracao: $("ncModo").value,
      limite_total: $("ncLimTotal").value,
      limite_por_usuario: $("ncLimUser").value,
      usuarios_contratados: $("ncUsuarios").value,
      ...validadeInicial($("ncValidade").value),
      status: "ATIVA"
    });
    $("novaEmpresaMsg").textContent = "✅ Empresa criada. Agora crie os acessos dos operadores nela.";
    $("ncNome").value = "";
    await loadContasPlataforma();
  } catch (e) {
    $("novaEmpresaMsg").textContent = "❌ " + e.message;
  }
});

// Cria o login na plataforma para um operador que ainda não tem, e já grava
// o vínculo aqui no Coletor. Uma ação só, em vez de dois cadastros manuais.
async function criarAcessoPlataforma(login, nome) {
  if (!CONTAS_CACHE.length) { alert("Carregue as contas primeiro (botão Atualizar em 'Limites de envio')."); return; }

  const email = prompt(`E-mail de login na plataforma para "${nome || login}":`);
  if (!email) return;

  const lista = CONTAS_CACHE.map((c, i) => `${i + 1}) ${c.nome_conta || c.conta_id}`).join("\n");
  const escolha = prompt("Em qual empresa este operador entra?\n\n" + lista + "\n\nDigite o número:");
  if (!escolha) return;
  const conta = CONTAS_CACHE[parseInt(escolha, 10) - 1];
  if (!conta) { alert("Opção inválida."); return; }

  // A extensão não usa mais senha para entrar no pool: o servidor
  // (/api/ext-sessao) gera o acesso pelo e-mail. O login da plataforma recebe
  // uma senha aleatória forte que não fica guardada em lugar nenhum.
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const senha = btoa(String.fromCharCode(...bytes)).replace(/[^A-Za-z0-9]/g, "") + "Aa1!";

  try {
    await apiContas({
      acao: "criar_usuario", conta_id: conta.conta_id,
      nome: nome || login, email_login: email, senha, perfil: "OPERADOR"
    });
  } catch (e) {
    // Já existe login com esse e-mail na plataforma: só vincula, sem mexer na senha dele.
    if (!/já existe/i.test(e.message)) { alert("❌ " + e.message); return; }
  }

  try {
    const resp = await rpc("rpc_admin_upsert_usuario", {
      p_admin_password: ADMIN_PASS, p_login: login, p_senha: "", p_nome: nome || login,
      p_ativo: true, p_horario_coleta: "",
      p_email_plataforma: email, p_conta_id_plataforma: conta.conta_id,
      p_senha_plataforma: null, p_limite_pool: ""
    });
    if (!resp.ok) { alert("❌ " + resp.error); return; }
    alert(`✅ Acesso criado.\n\nEmpresa: ${conta.nome_conta || conta.conta_id}\n\nO operador entra na extensão com o login de sempre e o acesso ao pool vem junto (precisa da extensão atualizada).`);
    loadUsuarios();
  } catch (e) {
    alert("❌ " + e.message);
  }
}

// Quem está logado agora — pra sempre dar pra saber, olhando a barra do
// topo, sem precisar adivinhar ou perguntar.
let CURRENT_ADMIN = null;

async function pegarIpPublico() {
  try {
    const r = await fetch("https://api.ipify.org?format=json");
    const d = await r.json();
    return d.ip || null;
  } catch {
    return null; // rede bloqueada/lenta — segue sem IP, não trava o login
  }
}

function renderWhoInfo() {
  const el = $("whoInfo");
  if (!el || !CURRENT_ADMIN) return;
  const a = CURRENT_ADMIN;
  const empresaLabel = a.conta_id_plataforma ? esc(nomeDaConta(a.conta_id_plataforma)) : "super-admin";
  const anterior = a.login_anterior_em
    ? `último acesso anterior: ${esc(new Date(a.login_anterior_em).toLocaleString('pt-BR'))}${a.login_anterior_ip ? ' · IP ' + esc(a.login_anterior_ip) : ''}`
    : "primeiro acesso registrado";
  el.innerHTML = `👤 <b>${esc(a.nome || a.login)}</b> (${esc(a.login)}) · ${empresaLabel}<br><span style="opacity:.8">${anterior}</span>`;
  el.classList.remove("hide");
}

async function fazerLogin(pass) {
  const ip = await pegarIpPublico();
  const resp = await rpc("rpc_admin_login", { p_admin_password: pass, p_ip: ip });
  if (!resp.ok) return resp;
  // Nível "Só agendamentos" nunca deve ver o painel completo (operadores,
  // empresas, administradores, etc.) — mesmo que a senha seja válida, o
  // acesso dela é só o Kanban de agendamentos. Antes disso não era checado
  // em lugar nenhum: a senha certa sempre abria o painel inteiro.
  if (resp.nivel === "agendamentos") {
    sessionStorage.setItem("catho_admin_pass", pass);
    location.href = "/agendamentos";
    return resp;
  }
  ADMIN_PASS = pass;
  sessionStorage.setItem("catho_admin_pass", pass);
  CURRENT_ADMIN = resp;
  showApp();
  renderWhoInfo(); // primeira tentativa — reforçada de novo quando as contas carregarem (pro nome da empresa aparecer)
  return resp;
}

$("btnEntrar").addEventListener("click", async () => {
  const pass = $("adminPass").value;
  if (!pass) { $("loginMsg").textContent = "Digite a senha."; return; }
  $("loginMsg").textContent = "Verificando...";
  try {
    const resp = await fazerLogin(pass);
    if (!resp.ok) { $("loginMsg").textContent = "❌ " + resp.error; return; }
  } catch (e) {
    $("loginMsg").textContent = "❌ " + e.message;
  }
});

// Plano do "CRECI + Instagram" de cada login (SQL CRECI_IG_PLANO_1):
// gratis (padrão, até 5 perfis) → liberado (sem limite) → bloqueado.
// null = o SQL ainda não rodou (o botão não aparece).
let ACESSO_CRECI_CIDADE = null;
const CRECI_IG_PLANOS = {
  gratis:    { rot: "grátis (5)", classe: "ghost",     prox: "liberado",  dica: "Usa o CRECI + Instagram com até 5 perfis no 📸 Meus perfis. Clique para liberar sem limite." },
  liberado:  { rot: "liberado",   classe: "secondary", prox: "bloqueado", dica: "Sem limite de perfis. Clique para bloquear." },
  bloqueado: { rot: "bloqueado",  classe: "danger",    prox: "gratis",    dica: "A aba não aparece para este login. Clique para voltar ao grátis (5)." }
};
async function loadAcessoCreciCidade() {
  try {
    const r = await rpc("rpc_admin_creci_ig_plano", { p_admin_password: ADMIN_PASS });
    ACESSO_CRECI_CIDADE = r && r.ok ? (r.planos || {}) : null;
  } catch (_) { ACESSO_CRECI_CIDADE = null; }
}

// Catho liberada por login (SQL CATHO_1). null = SQL ainda não rodou (botão não aparece).
let ACESSO_CATHO = null;
async function loadAcessoCatho() {
  try {
    const r = await rpc("rpc_admin_acesso_catho", { p_admin_password: ADMIN_PASS });
    ACESSO_CATHO = r && r.ok ? new Set(r.logins || []) : null;
  } catch (_) { ACESSO_CATHO = null; }
}

// Disparo de e-mail liberado por login + limite/dia (SQL EMAIL_1). Map login->limite.
// null = SQL ainda não rodou (botão não aparece).
let EMAIL_ACESSO = null;
async function loadAcessoEmail() {
  try {
    const r = await rpc("rpc_admin_email_acesso", { p_admin_password: ADMIN_PASS });
    EMAIL_ACESSO = r && r.ok ? new Map((r.contas || []).map(c => [c.login, c.limite])) : null;
  } catch (_) { EMAIL_ACESSO = null; }
}

// Resposta automatizada no WhatsApp (Fase 1). null = SQL ainda não rodou.
let RESPOSTA_AUTO = null;
async function loadAcessoRespostaAuto() {
  try {
    const r = await rpc("rpc_admin_resposta_auto_acesso", { p_admin_password: ADMIN_PASS });
    RESPOSTA_AUTO = r && r.ok ? new Set(r.contas || []) : null;
  } catch (_) { RESPOSTA_AUTO = null; }
}

async function loadUsuarios() {
  try {
    const [resp] = await Promise.all([
      rpc("rpc_admin_list_usuarios", { p_admin_password: ADMIN_PASS }),
      loadValidadeOperadores(),
      loadFiltrosAtrasados(),
      loadAcessoCreciCidade(),
      loadAcessoCatho(),
      loadAcessoEmail(),
      loadAcessoRespostaAuto()
    ]);
    if (!resp.ok) { alert("Sessão expirou: " + resp.error); location.reload(); return; }
    renderUsuarios(resp.usuarios || []);
    renderAvisosValidade();
    preencherOperadoresRanking();
  } catch (e) {
    alert("Falha ao carregar: " + e.message);
  }
}

let USUARIOS_COLETOR_CACHE = []; // para o "Entregar para" dos filtros
function renderUsuarios(list) {
  USUARIOS_COLETOR_CACHE = list || [];
  crPreencherOperadores();
  fpCarregarLista();
  const tbody = $("listaUsuarios");
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="8"><small>Nenhum operador cadastrado ainda.</small></td></tr>';
    return;
  }
  tbody.innerHTML = list.map(u => `
    <tr>
      <td>${esc(u.login)}<br><small class="statusColetaBadge" data-login-badge="${esc(u.login)}"></small><span class="filtrosBadge" data-filtros-badge="${esc(u.login)}"></span></td>
      <td>${esc(u.nome_operador)}</td>
      <td><span class="badge ${u.ativo ? '' : 'bloqueado'}">${u.ativo ? 'Ativo' : 'Bloqueado'}</span><span class="opLive" data-op-live="${esc(u.login)}"></span></td>
      <td>${celulaValidadeOperador(u)}</td>
      <td>${celulaUsoOperador(u)}</td>
      <td>${u.horario_coleta ? `⏰ ${esc(u.horario_coleta)}` : '<small style="color:#999">—</small>'}</td>
      <td>${u.email_plataforma
            ? `<small>🔗 ${esc(u.email_plataforma)}<br>
                 <span style="color:#888">${esc(u.conta_id_plataforma || 'sem conta')}</span><br>
                 <span style="color:${u.limite_pool != null ? '#5b21b6' : '#999'}">teto: ${u.limite_pool != null ? u.limite_pool : 'só o da empresa'}</span>
                 <br>
                 <button data-login="${esc(u.login)}" class="ghost desvincularBtn" style="padding:3px 7px;font-size:10px;margin-top:4px">Desvincular</button>
               </small>`
            : `<button data-login="${esc(u.login)}" data-nome="${esc(u.nome_operador||'')}" class="secondary criarAcessoBtn" style="padding:4px 8px;font-size:11px">+ Criar acesso</button>`}</td>
      <td>
        <span class="opDisparo" data-op-disparo="${esc(u.login)}"></span>
        <button data-login="${esc(u.login)}" data-nome="${esc(u.nome_operador)}" data-ativo="${u.ativo}" data-horario="${esc(u.horario_coleta||'')}" data-email="${esc(u.email_plataforma||'')}" data-conta="${esc(u.conta_id_plataforma||'')}" data-limite="${u.limite_pool != null ? u.limite_pool : ''}" data-agenda="${esc(u.agenda_tipos||'')}" class="ghost editBtn" style="padding:4px 8px;font-size:11px">Editar</button>
        <button data-login="${esc(u.login)}" data-ativo="${u.ativo}" class="${u.ativo ? 'danger' : 'secondary'} toggleBtn" style="padding:4px 8px;font-size:11px">${u.ativo ? 'Bloquear' : 'Reativar'}</button>
        <button data-login="${esc(u.login)}" data-nome="${esc(u.nome_operador||u.login)}" class="danger excluirOperadorBtn" style="padding:4px 8px;font-size:11px">Excluir</button>
        <button data-login="${esc(u.login)}" data-nome="${esc(u.nome_operador||u.login)}" class="ghost usoBtn" style="padding:4px 8px;font-size:11px" title="Uso da extensão: tempo ligada, disparos por dia, enviadas/respostas">📊 Uso</button>
        <button data-login="${esc(u.login)}" class="ghost filtrosBtn" style="padding:4px 8px;font-size:11px">📋 Filtros</button>
        ${ACESSO_CATHO ? `<button data-login="${esc(u.login)}" data-ligado="${ACESSO_CATHO.has(u.login) ? '1' : ''}" class="${ACESSO_CATHO.has(u.login) ? 'secondary' : 'ghost'} cathoBtn" style="padding:4px 8px;font-size:11px" title="Mostra a aba Catho em Contatos. Oculta por padrão — parceiros usam só Minha lista (CSV).">🗂 Catho: ${ACESSO_CATHO.has(u.login) ? 'liberada' : 'não'}</button>` : ''}
        ${EMAIL_ACESSO ? `<button data-login="${esc(u.login)}" data-ligado="${EMAIL_ACESSO.has(u.login) ? '1' : ''}" class="${EMAIL_ACESSO.has(u.login) ? 'secondary' : 'ghost'} emailBtn" style="padding:4px 8px;font-size:11px" title="Libera a ferramenta de disparo de e-mail (Banco de Novos Talentos) para este login.">📧 E-mail: ${EMAIL_ACESSO.has(u.login) ? 'liberado' : 'não'}</button>${EMAIL_ACESSO.has(u.login) ? `<button data-login="${esc(u.login)}" data-limite="${EMAIL_ACESSO.get(u.login)}" class="ghost emailLimiteBtn" style="padding:4px 8px;font-size:11px" title="Quantos e-mails por dia esta conta pode enviar">✏️ ${EMAIL_ACESSO.get(u.login)}/dia</button>` : ''}` : ''}
        ${RESPOSTA_AUTO ? `<button data-login="${esc(u.login)}" data-ligado="${RESPOSTA_AUTO.has(u.login) ? '1' : ''}" class="${RESPOSTA_AUTO.has(u.login) ? 'secondary' : 'ghost'} respAutoBtn" style="padding:4px 8px;font-size:11px" title="Libera o motor de resposta automatizada no WhatsApp (sugerir/auto) para este login.">🤖 Resposta auto: ${RESPOSTA_AUTO.has(u.login) ? 'liberada' : 'não'}</button>` : ''}
        ${RESPOSTA_AUTO ? `<button data-login="${esc(u.login)}" class="ghost respLinkBtn" style="padding:4px 8px;font-size:11px" title="Gera e copia o link pra o operador configurar as respostas e o follow-up">🔗 Link respostas</button>` : ''}
        ${ACESSO_CRECI_CIDADE ? (() => { const pl = CRECI_IG_PLANOS[ACESSO_CRECI_CIDADE[u.login]] ? ACESSO_CRECI_CIDADE[u.login] : 'gratis', P = CRECI_IG_PLANOS[pl]; return `<button data-login="${esc(u.login)}" data-prox="${P.prox}" class="${P.classe} creciCidadeBtn" style="padding:4px 8px;font-size:11px" title="${P.dica}">📍 CRECI + Instagram: ${P.rot}</button>`; })() : ''}
        <button data-login="${esc(u.login)}" data-conta="${esc(u.conta_id_plataforma||'')}" class="ghost resumoBtn" style="padding:4px 8px;font-size:11px" title="Resumo do período para mandar ao cliente (imprime ou salva em PDF)">📊 Resumo</button>
        <button data-login="${esc(u.login)}" data-nome="${esc(u.nome_operador||u.login)}" class="ghost novaContagemBtn" style="padding:4px 8px;font-size:11px" title="Zera os números do funil deste operador para medir uma nova fase. Não apaga leads nem conversas.">↺ Nova contagem</button>
      </td>
    </tr>
    <tr class="filtrosRow hide" data-login-row="${esc(u.login)}"><td colspan="8"><div class="filtrosPainel" data-login="${esc(u.login)}"></div></td></tr>
    <tr class="usoRow hide" data-uso-row="${esc(u.login)}"><td colspan="8" style="background:#faf7fc"></td></tr>
  `).join('');

  tbody.querySelectorAll(".filtrosBtn").forEach(btn => {
    btn.addEventListener("click", () => toggleFiltrosPanel(btn.dataset.login));
  });
  tbody.querySelectorAll(".usoBtn").forEach(btn => {
    btn.addEventListener("click", () => toggleUsoOperador(btn.dataset.login, btn.dataset.nome));
  });
  tbody.querySelectorAll(".creciCidadeBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const r = await rpc("rpc_admin_creci_ig_plano", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_plano: btn.dataset.prox });
        if (!r || !r.ok) throw new Error((r && r.error) || "Não foi possível salvar");
        ACESSO_CRECI_CIDADE = r.planos || {};
        renderUsuarios(USUARIOS_COLETOR_CACHE);
      } catch (e) { alert(e.message); btn.disabled = false; }
    });
  });
  tbody.querySelectorAll(".cathoBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const ligar = !btn.dataset.ligado;
      btn.disabled = true;
      try {
        const r = await rpc("rpc_admin_acesso_catho", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_ligar: ligar });
        if (!r || !r.ok) throw new Error((r && r.error) || "Não foi possível salvar");
        ACESSO_CATHO = new Set(r.logins || []);
        renderUsuarios(USUARIOS_COLETOR_CACHE);
      } catch (e) { alert(e.message); btn.disabled = false; }
    });
  });
  // E-mail: liberar/bloquear a ferramenta de disparo por login.
  tbody.querySelectorAll(".emailBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const ligar = !btn.dataset.ligado;
      btn.disabled = true;
      try {
        const r = await rpc("rpc_admin_email_acesso", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_ligar: ligar });
        if (!r || !r.ok) throw new Error((r && r.error) || "Não foi possível salvar");
        EMAIL_ACESSO = new Map((r.contas || []).map(c => [c.login, c.limite]));
        renderUsuarios(USUARIOS_COLETOR_CACHE);
      } catch (e) { alert(e.message); btn.disabled = false; }
    });
  });
  // Resposta automatizada: liberar/bloquear o motor de resposta por login.
  tbody.querySelectorAll(".respAutoBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const ligar = !btn.dataset.ligado;
      btn.disabled = true;
      try {
        const r = await rpc("rpc_admin_resposta_auto_acesso", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_ligar: ligar });
        if (!r || !r.ok) throw new Error((r && r.error) || "Não foi possível salvar");
        RESPOSTA_AUTO = new Set(r.contas || []);
        renderUsuarios(USUARIOS_COLETOR_CACHE);
      } catch (e) { alert(e.message); btn.disabled = false; }
    });
  });
  // Resposta automatizada: gerar e copiar o link de config pro operador.
  tbody.querySelectorAll(".respLinkBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const r = await rpc("rpc_admin_resposta_link", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login });
        if (!r || !r.ok) throw new Error((r && r.error) || "Não foi possível gerar o link");
        try { await navigator.clipboard.writeText(r.url); } catch (_) {}
        prompt("Link de configuração do operador (copiado). Mande pra ele pelo WhatsApp:", r.url);
      } catch (e) { alert(e.message); } finally { btn.disabled = false; }
    });
  });
  // E-mail: ajustar quantos envios por dia essa conta pode.
  tbody.querySelectorAll(".emailLimiteBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const atual = btn.dataset.limite;
      const v = prompt("Quantos e-mails por dia esta conta pode enviar? (1 a 2000)", atual);
      if (v === null) return;
      const n = parseInt(v, 10);
      if (!n || n < 1 || n > 2000) { alert("Informe um número entre 1 e 2000."); return; }
      btn.disabled = true;
      try {
        const r = await rpc("rpc_admin_email_acesso", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_limite: n });
        if (!r || !r.ok) throw new Error((r && r.error) || "Não foi possível salvar");
        EMAIL_ACESSO = new Map((r.contas || []).map(c => [c.login, c.limite]));
        renderUsuarios(USUARIOS_COLETOR_CACHE);
      } catch (e) { alert(e.message); btn.disabled = false; }
    });
  });
  // Resumo do período (resumo-cliente.html). window.open sem noopener leva a
  // sessão de admin desta aba junto (sessionStorage).
  tbody.querySelectorAll(".resumoBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      const v = VALIDADE_OPER[btn.dataset.login] || {};
      const hoje = hojeBR();
      const de = v.acesso_inicio && v.acesso_inicio <= hoje ? v.acesso_inicio : somarPeriodo(hoje, "-29:d");
      const emp = btn.dataset.conta ? nomeDaConta(btn.dataset.conta) : "";
      window.open(`resumo-cliente.html?login=${encodeURIComponent(btn.dataset.login)}&de=${de}&ate=${hoje}${emp ? "&empresa=" + encodeURIComponent(emp) : ""}`, "_blank");
    });
  });
  tbody.querySelectorAll(".validadeOperBtn").forEach(btn => {
    btn.addEventListener("click", () => editarValidadeOperador(btn.dataset.login, btn.dataset.modo));
  });
  aplicarBadgesColeta(); // já aplica o que tiver em cache, sem esperar o próximo poll
  aplicarBadgesFiltros(); // selo "tem filtro" com o que já está em cache
  rastrearFiltros();      // completa em segundo plano quem ainda não foi rastreado
  aplicarStatusOperadores(); // status online/versão + Pausar/Retomar (cache da Máquinas)

  // "Nova contagem" do funil (abordados → responderam → proposta → agendaram).
  // Fica só aqui no painel: a tela /agendamentos também é aberta pelo cliente.
  tbody.querySelectorAll(".novaContagemBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const nome = btn.dataset.nome;
      if (!confirm(`Começar uma nova contagem do funil para ${nome}?\n\n• Os números dele (abordados, responderam, proposta, agendaram) voltam a zero e passam a contar só o que for abordado a partir de agora.\n• Nenhum lead, conversa ou agendamento é apagado.\n• Os números de hoje ficam guardados como "contagem anterior" e continuam visíveis em /agendamentos e na bolha.\n\nNão dá para desfazer.`)) return;
      const nota = prompt("O que muda nesta nova fase? (opcional — ajuda a comparar depois)\nEx.: \"nova proposta com ajuda de custo maior\"", "");
      if (nota === null) return;
      btn.disabled = true;
      try {
        const resp = await rpc("rpc_admin_reiniciar_funil", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_nota: nota || null });
        if (!resp || !resp.ok) { alert("❌ " + ((resp && (resp.error || resp.message)) || "Não foi possível reiniciar a contagem.")); btn.disabled = false; return; }
        const n = resp.encerrado || {};
        alert(`✅ Nova contagem iniciada para ${nome}.\n\nContagem encerrada: ${n.abordados||0} abordados · ${n.responderam||0} responderam · ${n.proposta||0} receberam a proposta · ${n.agendaram||0} agendaram · ${n.pararam_na_proposta||0} pararam na proposta.`);
        btn.disabled = false;
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".excluirOperadorBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Excluir o operador "${btn.dataset.nome}" (${btn.dataset.login})?\n\nSó funciona se ele ainda não coletou nenhum lead — se já coletou, use "Bloquear" em vez de excluir.\n\nIsso NÃO apaga o login dele na plataforma Novos Talentos (se tiver); pra isso use Excluir em "Usuários da plataforma".`)) return;
      btn.disabled = true;
      try {
        const resp = await rpc("rpc_admin_excluir_usuario", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login });
        if (!resp.ok) { alert("❌ " + resp.error); btn.disabled = false; return; }
        loadUsuarios();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".editBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      $("fLogin").value = btn.dataset.login;
      $("fLogin").disabled = true;
      $("fSenha").value = "";
      $("fNome").value = btn.dataset.nome;
      $("fAtivo").value = btn.dataset.ativo;
      $("fHorario").value = btn.dataset.horario || "";
      $("fEmailPlataforma").value = btn.dataset.email || "";
      $("fEmailRhi").value = "";
      $("fSenhaRhi").value = "";
      // Se as contas ainda não carregaram (sem token, ou API lenta), o select
      // não tem a opção e o valor não "cola" — aí o salvar reclamava que faltava
      // a conta. Cria a opção na hora para preservar o vínculo que já existe.
      const selConta = $("fContaPlataforma");
      const contaAtual = btn.dataset.conta || "";
      if (contaAtual && !Array.from(selConta.options).some(o => o.value === contaAtual)) {
        selConta.insertAdjacentHTML("beforeend", `<option value="${esc(contaAtual)}">${esc(contaAtual)}</option>`);
      }
      selConta.value = contaAtual;
      $("fLimitePool").value = btn.dataset.limite || "";
      setAgendaTipos(btn.dataset.agenda || "");
      // A seção "Adicionar / editar operador" pode estar recolhida (sanfona):
      // abre ela e rola até o formulário, senão "não aparece nada".
      const formCard = $("fLogin").closest(".card");
      if (formCard) { formCard.classList.remove("recolhido"); formCard.scrollIntoView({ behavior: "smooth", block: "start" }); }
      else window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  tbody.querySelectorAll(".criarAcessoBtn").forEach(btn => {
    btn.addEventListener("click", () => criarAcessoPlataforma(btn.dataset.login, btn.dataset.nome));
  });


  tbody.querySelectorAll(".desvincularBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Desvincular "${btn.dataset.login}" da plataforma?\n\nEle continua coletando normalmente, mas perde o acesso ao banco de talentos.\n\nO login na plataforma NÃO é apagado — pra isso use Excluir em "Usuários da plataforma".`)) return;
      btn.disabled = true;
      try {
        const resp = await rpc("rpc_admin_desvincular_plataforma", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login });
        if (!resp.ok) { alert("❌ " + resp.error); btn.disabled = false; return; }
        loadUsuarios();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  tbody.querySelectorAll(".toggleBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const novoAtivo = btn.dataset.ativo !== "true";
      if (!confirm(`${novoAtivo ? "Reativar" : "Bloquear"} o operador "${btn.dataset.login}"?`)) return;
      try {
        const resp = await rpc("rpc_admin_set_ativo", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_ativo: novoAtivo });
        if (!resp.ok) { alert("❌ " + resp.error); return; }
        loadUsuarios();
      } catch (e) {
        alert("❌ " + e.message);
      }
    });
  });
}

// ───────────────────────── "Coletando agora?" (status ao vivo) ─────────────────────────
// Poll simples a cada 20s — mostra 🟢 direto na lista de operadores, sem
// precisar abrir o painel de filtros de cada um pra saber quem está rodando.
let STATUS_COLETA_CACHE = {}; // login -> coletando_desde (string ISO) | null
let STATUS_COLETA_INTERVAL = null;
let STATUS_COLETA_FALHAS = 0;

async function refreshStatusColeta() {
  if (!ADMIN_PASS) return; // sem sessão válida — nem tenta (evita martelar o backend deslogado)
  try {
    const resp = await rpc("rpc_admin_status_coleta", { p_admin_password: ADMIN_PASS });
    STATUS_COLETA_CACHE = {};
    (Array.isArray(resp) ? resp : []).forEach(r => { STATUS_COLETA_CACHE[r.login] = r.coletando_desde; });
    aplicarBadgesColeta();
    STATUS_COLETA_FALHAS = 0;
  } catch (e) {
    // depois de várias falhas seguidas (ex: senha mudou, sessão velha numa aba
    // esquecida aberta) para de tentar, em vez de martelar o backend pra sempre
    STATUS_COLETA_FALHAS++;
    if (STATUS_COLETA_FALHAS >= 3 && STATUS_COLETA_INTERVAL) {
      clearInterval(STATUS_COLETA_INTERVAL);
      STATUS_COLETA_INTERVAL = null;
    }
  }
}

let BQ_AUTO_CARREGADA = false;
function iniciarPollingStatusColeta() {
  STATUS_COLETA_FALHAS = 0;
  refreshStatusColeta();
  loadMaquinas();
  // Base qualificada já aberta com tudo (e a lista de cidades preenchida),
  // sem precisar clicar em Buscar na primeira vez.
  if (!BQ_AUTO_CARREGADA) { BQ_AUTO_CARREGADA = true; loadBaseQualificada(); loadSites(); loadContratando(); }
  if (MAQUINAS_INTERVAL) clearInterval(MAQUINAS_INTERVAL);
  MAQUINAS_INTERVAL = setInterval(() => { if (!document.hidden) loadMaquinas(); }, 60000);
  if (STATUS_COLETA_INTERVAL) clearInterval(STATUS_COLETA_INTERVAL);
  STATUS_COLETA_INTERVAL = setInterval(refreshStatusColeta, 20000);
}

function estaColetandoAgora(login) {
  const desde = STATUS_COLETA_CACHE[login];
  if (!desde) return false;
  const ms = Date.now() - new Date(desde).getTime();
  // ignora "preso" há mais de 20min — provável crash/fechou o Chrome sem limpar
  return ms >= 0 && ms < 20 * 60 * 1000;
}

function aplicarBadgesColeta() {
  document.querySelectorAll(".statusColetaBadge").forEach(el => {
    const login = el.dataset.loginBadge;
    el.innerHTML = estaColetandoAgora(login) ? '<span style="color:#16a34a;font-weight:800">🟢 Coletando agora</span>' : '';
  });
}

// Selo "tem filtro cadastrado" por login. Não existe RPC em lote, então
// rastreamos uma vez (rpc_admin_listar_filtros por login, com cache) em segundo
// plano e marcamos quem tem ao menos 1 filtro. FILTROS_QTD_CACHE: login -> nº
// (undefined = ainda não sabido).
let FILTROS_QTD_CACHE = {};
let FILTROS_DEST_CACHE = {}; // login -> array de logins de destino ("entrega para")
let FILTROS_RASTREANDO = false;
function nomeOperador_(login) {
  const u = (USUARIOS_COLETOR_CACHE || []).find(x => x.login === login);
  return (u && u.nome_operador) ? u.nome_operador : login;
}
function aplicarBadgesFiltros() {
  document.querySelectorAll(".filtrosBadge").forEach(el => {
    const login = el.dataset.filtrosBadge;
    const n = FILTROS_QTD_CACHE[login];
    if (n === undefined){ el.innerHTML = ''; return; } // ainda rastreando
    if (!n){ el.innerHTML = '<br><span style="color:#aaa" title="Sem filtro de coleta cadastrado">sem filtro</span>'; return; }
    const dests = FILTROS_DEST_CACHE[login] || [];
    const entrega = dests.length
      ? `<br><span style="color:#b45309;font-weight:700" title="Coleta aqui e entrega para a fila de outro login">↳ entrega p/ ${dests.map(d => esc(nomeOperador_(d))).join(', ')}</span>`
      : '<br><span style="color:#888" title="Os contatos entram na própria fila deste login">↳ própria fila</span>';
    el.innerHTML = `<br><span style="color:#5b21b6;font-weight:800" title="Tem ${n} filtro(s) de coleta cadastrado(s)">📋 ${n} filtro${n > 1 ? 's' : ''}</span>${entrega}`;
  });
}
async function rastrearFiltros(force) {
  if (FILTROS_RASTREANDO) return;
  const logins = (USUARIOS_COLETOR_CACHE || []).map(u => u.login);
  const pendentes = logins.filter(l => force || FILTROS_QTD_CACHE[l] === undefined);
  if (!pendentes.length){ aplicarBadgesFiltros(); return; }
  FILTROS_RASTREANDO = true;
  try {
    // concorrência pequena (4 por vez) pra não sobrecarregar o banco
    const fila = pendentes.slice();
    const trabalhador = async () => {
      while (fila.length) {
        const login = fila.shift();
        try {
          const [resp, dest] = await Promise.all([
            rpc("rpc_admin_listar_filtros", { p_admin_password: ADMIN_PASS, p_login: login }),
            rpc("rpc_admin_destinos_filtros", { p_admin_password: ADMIN_PASS, p_login: login }).catch(() => null)
          ]);
          FILTROS_QTD_CACHE[login] = Array.isArray(resp) ? resp.length : 0;
          const ds = (dest && dest.ok) ? (dest.destinos || []) : [];
          FILTROS_DEST_CACHE[login] = [...new Set(ds.map(d => d.destino_login).filter(Boolean))];
        } catch (_) { FILTROS_QTD_CACHE[login] = FILTROS_QTD_CACHE[login] || 0; FILTROS_DEST_CACHE[login] = FILTROS_DEST_CACHE[login] || []; }
        aplicarBadgesFiltros();
      }
    };
    await Promise.all([trabalhador(), trabalhador(), trabalhador(), trabalhador()]);
  } finally {
    FILTROS_RASTREANDO = false;
    aplicarBadgesFiltros();
  }
}

// ───────────────────────── Filtros de coleta (por operador) ─────────────────────────
// Antes só existiam no navegador de cada operador. Agora moram no banco —
// o admin edita de longe e ainda consegue mandar "Rodar agora" remotamente
// (a extensão do operador checa comando pendente a cada ~3min).

async function toggleFiltrosPanel(login) {
  const row = document.querySelector(`tr.filtrosRow[data-login-row="${CSS.escape(login)}"]`);
  if (!row) return;
  const estavaEscondido = row.classList.contains("hide");
  // fecha qualquer outro painel aberto — evita empilhar vários ao mesmo tempo
  document.querySelectorAll("tr.filtrosRow").forEach(r => r.classList.add("hide"));
  if (!estavaEscondido) return; // já estava aberto: o clique só fechou (feito acima)
  row.classList.remove("hide");
  await carregarFiltrosOperador(login);
}

async function carregarFiltrosOperador(login) {
  const painel = document.querySelector(`.filtrosPainel[data-login="${CSS.escape(login)}"]`);
  if (!painel) return;
  painel.innerHTML = "<small>Carregando filtros...</small>";
  try {
    const [resp, dest] = await Promise.all([
      rpc("rpc_admin_listar_filtros", { p_admin_password: ADMIN_PASS, p_login: login }),
      // Destinos dos filtros (SQL DEST_1). Sem o SQL, o seletor não aparece.
      rpc("rpc_admin_destinos_filtros", { p_admin_password: ADMIN_PASS, p_login: login }).catch(() => null)
    ]);
    const destinos = (dest && dest.ok) ? Object.fromEntries((dest.destinos || []).filter(d => d.destino_login).map(d => [String(d.id), d.destino_login])) : null;
    // Horário próprio de cada filtro (SQL DEST_2). Sem o SQL, o campo não aparece.
    const horarios = (dest && dest.ok && (dest.destinos || []).some(d => "horario" in d)) || (dest && dest.ok && !(dest.destinos || []).length)
      ? Object.fromEntries((dest.destinos || []).filter(d => d.horario).map(d => [String(d.id), d.horario])) : null;
    const usuario = USUARIOS_COLETOR_CACHE.find(u => u.login === login);
    // mantém o selo "tem filtro / entrega p/" em dia sempre que o painel recarrega
    FILTROS_QTD_CACHE[login] = Array.isArray(resp) ? resp.length : 0;
    FILTROS_DEST_CACHE[login] = [...new Set((dest && dest.ok ? (dest.destinos || []) : []).map(d => d.destino_login).filter(Boolean))];
    aplicarBadgesFiltros();
    renderFiltrosOperador(login, Array.isArray(resp) ? resp : [], destinos, horarios, usuario && usuario.horario_coleta);
  } catch (e) {
    painel.innerHTML = `<small style="color:#c2410c">❌ ${esc(e.message)}</small>`;
  }
}

// Filtro com destino: o filtro roda no computador deste login (com a Catho
// dele), mas os contatos coletados entram na fila do login escolhido em
// "Entregar para", que dispara pelo próprio WhatsApp. Não vão para o pool.
function seletorDestino_(login, f, destinos) {
  if (!destinos) return "";
  const atual = destinos[String(f.id)] || "";
  const opcoes = USUARIOS_COLETOR_CACHE
    .filter(u => u.login !== login && (u.ativo || u.login === atual))
    .map(u => `<option value="${esc(u.login)}" ${u.login === atual ? "selected" : ""}>${esc(u.nome_operador || u.login)} (${esc(u.login)})</option>`).join("");
  return `<div style="margin-top:6px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
      <label style="font-size:11px;font-weight:700;color:${atual ? "#5b21b6" : "#555"}">📦 Entregar para:</label>
      <select class="destinoFiltroSel" data-id="${esc(f.id)}" style="font-size:11px;padding:3px 6px;max-width:260px">
        <option value="">Própria fila (${esc(login)})</option>${opcoes}
      </select>
      ${atual ? '<small style="color:#5b21b6">coleta aqui, o disparo é no computador do cliente</small>' : ""}
    </div>`;
}

// Horário próprio do filtro: roda nesse horário, todo dia, no computador do
// login dono do filtro. Vazio = segue o horário do login.
function seletorHorario_(f, horarios, horarioLogin) {
  if (!horarios) return "";
  const atual = horarios[String(f.id)] || "";
  return `<div style="margin-top:6px;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
      <label style="font-size:11px;font-weight:700;color:${atual ? "#5b21b6" : "#555"}">⏰ Horário deste filtro:</label>
      <input type="time" class="horarioFiltroInp" data-id="${esc(f.id)}" value="${esc(atual)}" style="font-size:11px;padding:2px 6px;width:auto">
      ${atual ? `<button type="button" class="ghost limparHorarioFiltroBtn" data-id="${esc(f.id)}" style="padding:2px 7px;font-size:10px">usar o do login</button>`
               : `<small style="color:#888">${horarioLogin ? "vazio = segue o horário do login (" + esc(horarioLogin) + ")" : "vazio = só roda manualmente (o login não tem horário)"}</small>`}
    </div>`;
}

function renderFiltrosOperador(login, filtros, destinos, horarios, horarioLogin) {
  const painel = document.querySelector(`.filtrosPainel[data-login="${CSS.escape(login)}"]`);
  if (!painel) return;

  const linhas = filtros.map(f => {
    const ultima = f.ultima_coleta
      ? new Date(f.ultima_coleta).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      : "ainda não rodou";
    return `
      <div style="background:#fff;border:1px solid #eee;border-radius:8px;padding:10px 12px;margin-top:8px;">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap">
          <div style="min-width:0;flex:1">
            <a href="${esc(f.link)}" target="_blank" style="font-size:12px;word-break:break-all">${esc(f.link)}</a>
            <div style="font-size:11px;color:#888;margin-top:2px">Páginas: ${f.paginas} • Coletados: ${f.coletados || 0} • Última coleta: ${ultima}${f.ultimo_erro ? ' • ⚠️ ' + esc(f.ultimo_erro) : ''}</div>
            ${seletorDestino_(login, f, destinos)}
            ${seletorHorario_(f, horarios, horarioLogin)}
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0;align-items:center">
            <span class="badge ${f.pausado ? 'pausado' : ''}">${f.pausado ? 'PAUSADO' : 'ATIVO'}</span>
            <button data-id="${esc(f.id)}" data-pausado="${f.pausado}" class="ghost toggleFiltroAdminBtn" style="padding:3px 8px;font-size:11px">${f.pausado ? '▶' : '⏸'}</button>
            <button data-id="${esc(f.id)}" class="danger excluirFiltroAdminBtn" style="padding:3px 8px;font-size:11px">✕</button>
          </div>
        </div>
      </div>`;
  }).join('') || '<small>Nenhum filtro cadastrado ainda.</small>';

  painel.innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
      <button type="button" class="secondary rodarAgoraBtn">▶ Rodar agora (coleta + disparo)</button>
      <button type="button" class="danger zerarFilaBtn">🗑 Zerar fila (reiniciar operação)</button>
      <button type="button" class="secondary operacaoNovaBtn" title="Encerra os contatos que ficaram em Novo, zera a fila e começa uma nova contagem do funil">🔄 Começar operação nova</button>
      <small style="color:#888">O computador/Chrome do operador precisa estar aberto — o comando é consumido em até 3min.</small>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <input type="text" class="novoFiltroLink" placeholder="Link de busca de currículos da Catho" style="flex:2;min-width:220px">
      <input type="number" class="novoFiltroPaginas" placeholder="Páginas" value="2" min="1" style="width:80px">
      <button type="button" class="secondary addFiltroAdminBtn">+ Adicionar</button>
    </div>
    ${linhas}
  `;

  painel.querySelector(".rodarAgoraBtn")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = "Enviando comando...";
    try {
      await rpc("rpc_admin_definir_comando", { p_admin_password: ADMIN_PASS, p_login: login, p_comando: { tipo: "RODAR_AGORA" } });
      alert("✅ Comando enviado. A extensão desse operador roda em até 3 minutos, assim que checar (precisa do Chrome dele aberto).");
    } catch (e) {
      alert("❌ " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  // "Zerar fila": limpa o que estava preso na fila/falhas/dúvidas desse
  // operador e para o disparo, sem mexer em quem já foi confirmado enviado
  // (não reenvia duplicado). Útil quando ele avisa que deu erro e você quer
  // recomeçar do zero sem precisar mexer no computador dele.
  painel.querySelector(".zerarFilaBtn")?.addEventListener("click", async (ev) => {
    if (!confirm(`Zerar a fila de envio de "${login}"?\n\nIsso limpa a fila pendente, os itens em falha/dúvida e para o disparo dele. Quem já foi confirmado enviado continua protegido (não recebe mensagem de novo). A próxima coleta recomeça do zero.`)) return;
    const btn = ev.currentTarget;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = "Enviando comando...";
    try {
      await rpc("rpc_admin_definir_comando", { p_admin_password: ADMIN_PASS, p_login: login, p_comando: { tipo: "ZERAR_FILA" } });
      alert("✅ Comando enviado. A fila desse operador é zerada em até 3 minutos, assim que a extensão dele checar (precisa do Chrome dele aberto).");
    } catch (e) {
      alert("❌ " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  painel.querySelector(".operacaoNovaBtn")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try { await comecarOperacaoNova(login, login); }
    finally { btn.disabled = false; }
  });

  painel.querySelector(".addFiltroAdminBtn")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    const link = painel.querySelector(".novoFiltroLink").value.trim();
    const paginas = parseInt(painel.querySelector(".novoFiltroPaginas").value, 10) || 2;
    if (!/catho\.com\.br\/curriculos\/busca\//i.test(link)) { alert("Link inválido — cole o link de uma busca de currículos da Catho."); return; }
    btn.disabled = true;
    try {
      await rpc("rpc_admin_salvar_filtro", { p_admin_password: ADMIN_PASS, p_login: login, p_link: link, p_paginas: paginas });
      carregarFiltrosOperador(login);
    } catch (e) {
      alert("❌ " + e.message);
      btn.disabled = false;
    }
  });

  painel.querySelectorAll(".toggleFiltroAdminBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await rpc("rpc_admin_atualizar_filtro", { p_admin_password: ADMIN_PASS, p_login: login, p_id: btn.dataset.id, p_pausado: btn.dataset.pausado !== "true" });
        carregarFiltrosOperador(login);
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });

  painel.querySelectorAll(".destinoFiltroSel").forEach(sel => {
    sel.addEventListener("change", async () => {
      const destino = sel.value;
      const nome = sel.options[sel.selectedIndex].textContent;
      if (destino && !confirm(`Entregar os contatos deste filtro para ${nome}?\n\nA coleta continua no computador de "${login}" (com a Catho dele). Os contatos entram na fila de ${nome}, que dispara pelo WhatsApp dele. Eles não vão para o pool nem para a fila de "${login}".`)) {
        carregarFiltrosOperador(login); return;
      }
      sel.disabled = true;
      try {
        const r = await rpc("rpc_admin_definir_destino_filtro", { p_admin_password: ADMIN_PASS, p_login: login, p_id: sel.dataset.id, p_destino: destino || null });
        if (r && r.ok === false) throw new Error(r.error || "Falha ao salvar");
        carregarFiltrosOperador(login);
      } catch (e) {
        alert("❌ " + e.message);
        carregarFiltrosOperador(login);
      }
    });
  });

  const salvarHorario = async (id, horario, el) => {
    if (el) el.disabled = true;
    try {
      const r = await rpc("rpc_admin_definir_horario_filtro", { p_admin_password: ADMIN_PASS, p_login: login, p_id: id, p_horario: horario || null });
      if (r && r.ok === false) throw new Error(r.error || "Falha ao salvar");
    } catch (e) {
      alert("❌ " + e.message);
    }
    carregarFiltrosOperador(login);
  };
  painel.querySelectorAll(".horarioFiltroInp").forEach(inp => {
    inp.addEventListener("change", () => { if (inp.value) salvarHorario(inp.dataset.id, inp.value, inp); });
  });
  painel.querySelectorAll(".limparHorarioFiltroBtn").forEach(btn => {
    btn.addEventListener("click", () => salvarHorario(btn.dataset.id, null, btn));
  });

  painel.querySelectorAll(".excluirFiltroAdminBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm("Excluir esse filtro de coleta?")) return;
      btn.disabled = true;
      try {
        await rpc("rpc_admin_excluir_filtro", { p_admin_password: ADMIN_PASS, p_login: login, p_id: btn.dataset.id });
        carregarFiltrosOperador(login);
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });
}

$("btnRefresh").addEventListener("click", loadUsuarios);

$("btnLimparForm").addEventListener("click", () => {
  $("fLogin").value = "";
  $("fLogin").disabled = false;
  $("fSenha").value = "";
  $("fNome").value = "";
  $("fAtivo").value = "true";
  $("fHorario").value = "";
  $("fEmailPlataforma").value = "";
  $("fContaPlataforma").value = "";
  $("fLimitePool").value = "";
  $("fEmailRhi").value = "";
  $("fSenhaRhi").value = "";
  setAgendaTipos(""); // volta a todos marcados
  $("formMsg").textContent = "";
});

// Aplica UMA senha nos dois lugares: login da extensão (tabela usuarios) e
// login da plataforma (Supabase Auth). É o que garante que nunca divirjam.
async function sincronizarSenhaComPlataforma(login, emailPlataforma, senha) {
  const data = await apiContas(null);
  const alvo = (data.usuarios || []).find(u => (u.email_login || "").toLowerCase() === emailPlataforma.toLowerCase());
  if (!alvo) throw new Error("Esse e-mail não existe na plataforma. Cadastre em 'Usuários da plataforma' primeiro.");

  const rSenha = await apiContas({ acao: "resetar_senha_usuario", usuario_id: alvo.usuario_id, senha });
  if (rSenha && rSenha.ok === false) throw new Error(rSenha.message || rSenha.error || "Falha ao redefinir a senha na plataforma.");

  // rpc_admin_upsert_usuario sempre responde HTTP 200 mesmo quando falha por
  // regra de negócio (ex: 0 linhas afetadas) — precisa checar o campo .ok do
  // corpo, não só o status HTTP. Foi essa checagem que faltava antes: o botão
  // dizia "sincronizado" mesmo quando nada tinha sido gravado.
  const rUpsert = await rpc("rpc_admin_upsert_usuario", {
    p_admin_password: ADMIN_PASS, p_login: login, p_senha: "", p_nome: "",
    p_ativo: true, p_horario_coleta: null,
    p_senha_plataforma: senha
  });
  if (!rUpsert.ok) throw new Error("Senha atualizada na plataforma, mas falhou ao gravar no Coletor: " + rUpsert.error);
}

// Tipos de agenda do operador: checkboxes <-> string "online,presencial,repasse".
// Vazio (ou as 3 marcadas) = todos. Nenhuma marcada = inválido (null).
function setAgendaTipos(str){
  const box = document.getElementById("fAgendaTipos"); if (!box) return;
  const sel = String(str || "").toLowerCase().split(/[,\s;]+/).filter(Boolean);
  const todos = sel.length === 0;
  box.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = todos || sel.includes(cb.value); });
}
function getAgendaTipos(){
  const box = document.getElementById("fAgendaTipos"); if (!box) return "";
  const m = [...box.querySelectorAll('input[type="checkbox"]:checked')].map(cb => cb.value);
  if (m.length === 0) return null;      // nenhum marcado = inválido
  if (m.length === 3) return "";        // todos = vazio
  return m.join(",");
}

$("btnSalvarUsuario").addEventListener("click", async () => {
  const login = $("fLogin").value.trim();
  const senha = $("fSenha").value;
  const nome = $("fNome").value.trim();
  const ativo = $("fAtivo").value === "true";
  const horario = $("fHorario").value || "";
  const emailPlataforma = $("fEmailPlataforma").value.trim();
  const contaPlataforma = $("fContaPlataforma").value;
  const emailRhi = $("fEmailRhi").value.trim();
  const senhaRhi = $("fSenhaRhi").value;
  if (!login) { $("formMsg").textContent = "❌ Login é obrigatório."; return; }
  if (emailPlataforma && !contaPlataforma) { $("formMsg").textContent = "❌ Escolha a conta da plataforma junto com o e-mail."; return; }
  const agendaTipos = getAgendaTipos();
  if (agendaTipos === null) { $("formMsg").textContent = "❌ Marque ao menos um tipo de agenda."; return; }

  $("formMsg").textContent = "Salvando...";
  try {
    const baseBody = {
      p_admin_password: ADMIN_PASS, p_login: login, p_senha: senha, p_nome: nome,
      p_ativo: ativo, p_horario_coleta: horario,
      p_email_plataforma: emailPlataforma, p_conta_id_plataforma: contaPlataforma,
      // Senha de plataforma não é mais guardada: a extensão entra no pool
      // pelo servidor (/api/ext-sessao), só com o e-mail.
      p_senha_plataforma: null,
      p_limite_pool: $("fLimitePool").value,
      // Corretores CRECI: só o e-mail; o acesso é gerado pelo servidor.
      p_email_rhi: emailRhi || null,
      p_senha_rhi: null
    };
    // Tenta com os tipos da agenda; se o banco ainda não tem o AGEND_6 (parâmetro
    // p_agenda_tipos inexistente), repete sem ele para não travar o salvamento.
    let resp, semAgenda = false;
    try {
      resp = await rpc("rpc_admin_upsert_usuario", { ...baseBody, p_agenda_tipos: agendaTipos });
    } catch (e) {
      resp = await rpc("rpc_admin_upsert_usuario", baseBody); semAgenda = true;
    }
    if (resp && !resp.ok && /agenda_tipos|p_agenda|function|PGRST|não existe|does not exist/i.test(resp.error || "")) {
      resp = await rpc("rpc_admin_upsert_usuario", baseBody); semAgenda = true;
    }
    if (!resp.ok) { $("formMsg").textContent = "❌ " + resp.error; return; }
    if (semAgenda) { try { toast && toast("⚠️ Operador salvo, mas os 'Tipos de agenda' não — falta rodar o SQL AGEND_6 no Supabase."); } catch (_) { } }

    const novo = !USUARIOS_COLETOR_CACHE.some(u => String(u.login).toLowerCase() === login.toLowerCase());
    if (novo && VALIDADE_PODE_EDITAR) {
      const p = $("fValidade").value;
      const v = await rpc("rpc_admin_definir_validade", {
        p_admin_password: ADMIN_PASS, p_login: login,
        p_inicio: hojeBR(), p_fim: p === "sem" ? null : somarPeriodo(hojeBR(), p)
      }).catch(e => ({ ok: false, error: e.message }));
      if (!v.ok) { $("formMsg").textContent = "⚠️ Operador salvo, mas a validade não: " + v.error; loadUsuarios(); return; }
    }

    $("formMsg").textContent = "✅ Salvo.";
    $("btnLimparForm").click();
    loadUsuarios();
  } catch (e) {
    $("formMsg").textContent = "❌ " + e.message;
  }
});

// ===== Administradores =====
async function loadAdmins() {
  try {
    const resp = await rpc("rpc_admin_list_admins", { p_admin_password: ADMIN_PASS });
    if (!resp.ok) return;
    renderAdmins(resp.admins || []);
  } catch (e) { /* silencioso */ }
}

function renderAdmins(list) {
  const tbody = $("listaAdmins");
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="7"><small>Nenhum admin cadastrado ainda.</small></td></tr>';
    return;
  }
  tbody.innerHTML = list.map(a => `
    <tr>
      <td>${esc(a.login)}</td>
      <td>${esc(a.nome)}</td>
      <td><span class="badge ${a.ativo ? '' : 'bloqueado'}">${a.ativo ? 'Ativo' : 'Bloqueado'}</span></td>
      <td>${a.nivel === 'agendamentos' ? 'Só agendamentos' : 'Completo'}</td>
      <td>${a.conta_id_plataforma ? `<small>${esc(nomeDaConta(a.conta_id_plataforma))}</small>` : '<small style="color:#999">— super-admin —</small>'}</td>
      <td>${a.operador_login ? `<small>${esc(a.operador_login)}</small>` : '<small style="color:#999">—</small>'}</td>
      <td>
        <button data-login="${esc(a.login)}" data-nome="${esc(a.nome)}" data-ativo="${a.ativo}" data-nivel="${esc(a.nivel||'completo')}" data-conta="${esc(a.conta_id_plataforma||'')}" data-operador="${esc(a.operador_login||'')}" class="ghost admEditBtn" style="padding:4px 8px;font-size:11px">Editar</button>
        <button data-login="${esc(a.login)}" data-ativo="${a.ativo}" class="${a.ativo ? 'danger' : 'secondary'} admToggleBtn" style="padding:4px 8px;font-size:11px">${a.ativo ? 'Bloquear' : 'Reativar'}</button>
        <button data-login="${esc(a.login)}" data-nome="${esc(a.nome)}" class="danger admExcluirBtn" style="padding:4px 8px;font-size:11px">Excluir</button>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll(".admEditBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      $("admLogin").value = btn.dataset.login;
      $("admLogin").disabled = true;
      $("admSenha").value = "";
      $("admNome").value = btn.dataset.nome;
      $("admAtivo").value = btn.dataset.ativo;
      $("admNivel").value = btn.dataset.nivel || "completo";
      const selConta = $("admConta");
      const contaAtual = btn.dataset.conta || "";
      if (selConta) {
        if (contaAtual && !Array.from(selConta.options).some(o => o.value === contaAtual)) {
          selConta.insertAdjacentHTML("beforeend", `<option value="${esc(contaAtual)}">${esc(contaAtual)}</option>`);
        }
        selConta.value = contaAtual;
      }
      if ($("admOperadorLogin")) $("admOperadorLogin").value = btn.dataset.operador || "";
      // Rolar até o fim da página parava de funcionar quando o Log de
      // auditoria (Fase 12) passou a existir depois desta seção — agora
      // rola direto até o campo Login do formulário de admin.
      $("admLogin").scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });

  tbody.querySelectorAll(".admToggleBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const novoAtivo = btn.dataset.ativo !== "true";
      if (!confirm(`${novoAtivo ? "Reativar" : "Bloquear"} o admin "${btn.dataset.login}"?`)) return;
      try {
        const resp = await rpc("rpc_admin_set_admin_ativo", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login, p_ativo: novoAtivo });
        if (!resp.ok) { alert("❌ " + resp.error); return; }
        loadAdmins();
      } catch (e) {
        alert("❌ " + e.message);
      }
    });
  });

  tbody.querySelectorAll(".admExcluirBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm(`Excluir o admin "${btn.dataset.nome}" (${btn.dataset.login})? Essa ação não pode ser desfeita.`)) return;
      btn.disabled = true;
      try {
        const resp = await rpc("rpc_admin_excluir_admin", { p_admin_password: ADMIN_PASS, p_login: btn.dataset.login });
        if (!resp.ok) { alert("❌ " + resp.error); btn.disabled = false; return; }
        loadAdmins();
      } catch (e) {
        alert("❌ " + e.message);
        btn.disabled = false;
      }
    });
  });
}

$("btnLimparAdminForm").addEventListener("click", () => {
  $("admLogin").value = "";
  $("admLogin").disabled = false;
  $("admSenha").value = "";
  $("admNome").value = "";
  $("admAtivo").value = "true";
  $("admNivel").value = "completo";
  if ($("admConta")) $("admConta").value = "";
  if ($("admOperadorLogin")) $("admOperadorLogin").value = "";
  $("admFormMsg").textContent = "";
});

$("btnSalvarAdmin").addEventListener("click", async () => {
  const login = $("admLogin").value.trim();
  const senha = $("admSenha").value;
  const nome = $("admNome").value.trim();
  const ativo = $("admAtivo").value === "true";
  const nivel = $("admNivel").value;
  const contaIdPlataforma = $("admConta") ? $("admConta").value : "";
  const operadorLogin = $("admOperadorLogin") ? $("admOperadorLogin").value.trim() : "";
  if (!login) { $("admFormMsg").textContent = "❌ Login é obrigatório."; return; }

  $("admFormMsg").textContent = "Salvando...";
  try {
    const resp = await rpc("rpc_admin_upsert_admin", { p_admin_password: ADMIN_PASS, p_login: login, p_senha: senha, p_nome: nome, p_ativo: ativo, p_nivel: nivel, p_conta_id_plataforma: contaIdPlataforma || null, p_operador_login: operadorLogin || null });
    if (!resp.ok) { $("admFormMsg").textContent = "❌ " + resp.error; return; }
    $("admFormMsg").textContent = "✅ Salvo.";
    $("btnLimparAdminForm").click();
    loadAdmins();
  } catch (e) {
    $("admFormMsg").textContent = "❌ " + e.message;
  }
});

function esc(s) { return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

// Quem já é super-admin aqui não precisa digitar senha de novo lá —
// a página de avaliações confia nessa mesma chave de localStorage.
$("btnAbrirAvaliacoes")?.addEventListener("click", () => {
  if (CURRENT_ADMIN && !CURRENT_ADMIN.conta_id_plataforma) {
    localStorage.setItem("rh_painel_ok", "Meldesouza1508$");
  }
  window.open("/admin-avaliacoes", "_blank", "noopener");
});

// ===== Logins da extensão RHIMOB_NT_ENRIQUECIMENTO (Novos Talentos) =====
let USUARIOS_ENRIQ_CACHE = [];

async function apiEnriquecimentoUsuarios(payload) {
  const login = (CURRENT_ADMIN && CURRENT_ADMIN.login) || "";
  const url = "/api/enriquecimento-usuarios?token=" + encodeURIComponent(ADMIN_PASS) + "&login=" + encodeURIComponent(login);
  const opts = payload
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
    : undefined;
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.message || "Falha na API de logins do Enriquecimento");
  return data;
}

async function loadUsuariosEnriquecimento() {
  const tbody = $("listaUsuariosEnriquecimento");
  if (!tbody) return;
  try {
    const data = await apiEnriquecimentoUsuarios(null);
    USUARIOS_ENRIQ_CACHE = data.usuarios || [];
    renderUsuariosEnriquecimento();
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="4"><small>❌ ${esc(e.message)}</small></td></tr>`;
  }
}

function renderUsuariosEnriquecimento() {
  const tbody = $("listaUsuariosEnriquecimento");
  if (!tbody) return;
  if (!USUARIOS_ENRIQ_CACHE.length) {
    tbody.innerHTML = '<tr><td colspan="4"><small>Nenhum login cadastrado ainda.</small></td></tr>';
    return;
  }
  tbody.innerHTML = USUARIOS_ENRIQ_CACHE.map(u => `
    <tr>
      <td><small>${esc(u.login)}</small></td>
      <td><small>${esc(u.nome || "—")}</small></td>
      <td><span class="badge ${u.ativo ? "" : "bloqueado"}">${u.ativo ? "Ativo" : "Inativo"}</span></td>
      <td style="white-space:nowrap">
        <button data-id="${esc(u.id)}" class="ghost euEditBtn" style="padding:4px 8px;font-size:11px">Editar</button>
        <button data-id="${esc(u.id)}" data-ativo="${u.ativo}" class="${u.ativo ? "danger" : "secondary"} euToggleBtn" style="padding:4px 8px;font-size:11px">${u.ativo ? "Desativar" : "Ativar"}</button>
      </td>
    </tr>
  `).join("");

  tbody.querySelectorAll(".euEditBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      const u = USUARIOS_ENRIQ_CACHE.find(x => String(x.id) === btn.dataset.id);
      if (!u) return;
      $("euId").value = u.id;
      $("euLogin").value = u.login;
      $("euNome").value = u.nome || "";
      $("euSenha").value = "";
      $("euSenhaLabel").textContent = "Senha (deixe em branco pra manter a atual)";
      $("euMsg").textContent = "";
    });
  });
  tbody.querySelectorAll(".euToggleBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const ativo = btn.dataset.ativo === "true";
      try {
        await apiEnriquecimentoUsuarios({ acao: "editar", id: btn.dataset.id, ativo: !ativo });
        await loadUsuariosEnriquecimento();
      } catch (e) {
        alert("❌ " + e.message);
      }
    });
  });
}

$("btnGerarSenhaEu")?.addEventListener("click", () => {
  $("euSenha").value = Math.random().toString(36).slice(2, 10) + "A1";
});

$("btnLimparUsuarioEnriquecimento")?.addEventListener("click", () => {
  $("euId").value = "";
  $("euLogin").value = "";
  $("euNome").value = "";
  $("euSenha").value = "";
  $("euSenhaLabel").textContent = "Senha";
  $("euMsg").textContent = "";
});

$("btnSalvarUsuarioEnriquecimento")?.addEventListener("click", async () => {
  const msg = $("euMsg");
  const id = $("euId").value.trim();
  const loginVal = $("euLogin").value.trim().toLowerCase();
  const nome = $("euNome").value.trim();
  const senha = $("euSenha").value.trim();
  if (!loginVal) { msg.textContent = "❌ Preencha o login."; return; }
  if (!id && (!senha || senha.length < 6)) { msg.textContent = "❌ Senha precisa ter pelo menos 6 caracteres."; return; }
  msg.textContent = "Salvando...";
  try {
    if (id) {
      await apiEnriquecimentoUsuarios({ acao: "editar", id, nome, senha: senha || undefined });
    } else {
      await apiEnriquecimentoUsuarios({ acao: "criar", login: loginVal, nome, senha });
    }
    msg.textContent = "✅ Salvo.";
    $("btnLimparUsuarioEnriquecimento").click();
    await loadUsuariosEnriquecimento();
  } catch (e) {
    msg.textContent = "❌ " + e.message;
  }
});

// Olhinho pra ver a senha de login do painel.
$("btnToggleAdminPass")?.addEventListener("click", () => {
  const input = $("adminPass");
  input.type = input.type === "password" ? "text" : "password";
});

// Enter em qualquer campo de um formulário aciona o botão de salvar dele —
// em vez de precisar clicar no botão toda vez.
function enterSubmete(inputIds, botaoId) {
  inputIds.forEach(id => {
    $(id)?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); $(botaoId)?.click(); }
    });
  });
}
enterSubmete(["adminPass"], "btnEntrar");
enterSubmete(["fLogin", "fSenha", "fNome", "fHorario", "fEmailPlataforma", "fLimitePool", "fEmailRhi", "fSenhaRhi"], "btnSalvarUsuario");
enterSubmete(["ncNome", "ncLimTotal", "ncLimUser", "ncUsuarios"], "btnSalvarEmpresa");
enterSubmete(["puNome", "puEmail", "puSenha"], "btnSalvarUsuarioPlataforma");
enterSubmete(["admLogin", "admSenha", "admNome", "admOperadorLogin"], "btnSalvarAdmin");

// ===== Validade de acesso (operadores + empresas das plataformas) =====
// Datas "AAAA-MM-DD" no dia de Brasília. O acesso vale até o fim do dia
// final; no dia seguinte o próprio banco bloqueia (SQL ACESSO_1 e ACESSO_2) —
// este painel só mostra, avisa e renova. Data final vazia = sem vencimento.
let VALIDADE_OPER = {};          // login -> linha de rpc_admin_validade_usuarios
let VALIDADE_HOJE = null;        // "hoje" do banco (evita relógio errado do PC)
let VALIDADE_PODE_EDITAR = false;
let VALIDADE_ERRO = "";
const AVISAR_DIAS_ANTES = 3;

function hojeBR() {
  return VALIDADE_HOJE || new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}
function dataBR(iso) {
  if (!iso) return "—";
  const [a, m, d] = String(iso).slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}
function diasAte(iso) {
  return Math.round((Date.parse(String(iso).slice(0, 10) + "T00:00:00Z") - Date.parse(hojeBR() + "T00:00:00Z")) / 86400000);
}
// "30:d" = 30 dias, "12:m" = 12 meses. 31/01 + 1 mês = 28/02 (não pula pra março).
function somarPeriodo(iso, periodo) {
  const [n, u] = String(periodo).split(":");
  const d = new Date(String(iso).slice(0, 10) + "T00:00:00Z");
  if (u === "m") {
    const dia = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + Number(n));
    const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(dia, ultimo));
  } else {
    d.setUTCDate(d.getUTCDate() + Number(n));
  }
  return d.toISOString().slice(0, 10);
}
function validadeInicial(periodo) {
  return { data_inicio: hojeBR(), data_fim: periodo === "sem" ? null : somarPeriodo(hojeBR(), periodo) };
}
function seloValidade(fim) {
  if (!fim) return { nivel: "sem", html: '<span class="selo sem">⚫ Sem vencimento</span>' };
  const dias = diasAte(fim);
  if (dias < 0) return { nivel: "vencido", dias, html: `<span class="selo vencido">🔴 Venceu em ${dataBR(fim)}</span>` };
  if (dias <= AVISAR_DIAS_ANTES) {
    const quando = dias === 0 ? "Vence hoje" : `Vence em ${dias} dia${dias > 1 ? "s" : ""}`;
    return { nivel: "logo", dias, html: `<span class="selo logo">🟡 ${quando}</span>` };
  }
  return { nivel: "ok", dias, html: `<span class="selo ok">🟢 ${dias} dias</span>` };
}
function botoesValidade(attrs, classe) {
  if (!VALIDADE_PODE_EDITAR) return "";
  return `<br><button ${attrs} class="${classe}" data-modo="renovar" style="padding:3px 7px;font-size:10px;margin-top:4px">🔄 Renovar</button>
    <button ${attrs} class="ghost ${classe}" data-modo="editar" style="padding:3px 7px;font-size:10px;margin-top:4px">📅 Datas</button>`;
}

async function loadValidadeOperadores() {
  try {
    const r = await rpc("rpc_admin_validade_usuarios", { p_admin_password: ADMIN_PASS });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    VALIDADE_HOJE = r.hoje || null;
    VALIDADE_PODE_EDITAR = !!r.pode_editar;
    VALIDADE_OPER = {};
    (r.usuarios || []).forEach(v => { VALIDADE_OPER[v.login] = v; });
    VALIDADE_ERRO = "";
  } catch (e) {
    VALIDADE_ERRO = /rpc_admin_validade_usuarios|function|não existe|does not exist|404/i.test(e.message)
      ? "Falta rodar o SQL ACESSO_1 no Supabase do Coletor."
      : e.message;
    // empresas das plataformas não dependem desse SQL: super-admin edita igual
    VALIDADE_PODE_EDITAR = !!(CURRENT_ADMIN && !CURRENT_ADMIN.conta_id_plataforma && CURRENT_ADMIN.nivel !== "agendamentos");
  }
  const box = $("fValidadeBox");
  if (box) box.classList.toggle("hide", !VALIDADE_PODE_EDITAR);
}

function celulaValidadeOperador(u) {
  if (VALIDADE_ERRO) return `<small style="color:#999">${esc(VALIDADE_ERRO)}</small>`;
  const v = VALIDADE_OPER[u.login];
  if (!v) return '<small style="color:#999">—</small>';
  const s = seloValidade(v.acesso_fim);
  const periodo = v.acesso_fim ? `<br><small style="color:#666">${dataBR(v.acesso_inicio)} → ${dataBR(v.acesso_fim)}</small>` : "";
  const motivo = v.bloqueado_por_vencimento ? '<br><small style="color:#991b1b">bloqueado por vencimento</small>' : "";
  return s.html + periodo + motivo + botoesValidade(`data-login="${esc(u.login)}"`, "validadeOperBtn");
}

function celulaUsoOperador(u) {
  const v = VALIDADE_OPER[u.login];
  if (!v || !v.uso) return '<small style="color:#999">—</small>';
  const x = v.uso, temPeriodo = !!v.acesso_inicio;
  const n = (tot, per) => `<b>${tot || 0}</b>${temPeriodo ? ` <span style="color:#888">(${per || 0})</span>` : ""}`;
  return `<small style="white-space:nowrap;line-height:1.6">
    📤 Abordados: ${n(x.abordados_total, x.abordados_periodo)}<br>
    🧩 Banco de Talentos: ${n(x.banco_total, x.banco_periodo)}<br>
    🏘️ CRECI: ${n(x.creci_total, x.creci_periodo)}<br>
    🔎 Catho: ${n(x.catho_total, x.catho_periodo)}
    ${temPeriodo ? `<br><span style="color:#888">(entre parênteses: desde ${dataBR(v.acesso_inicio)})</span>` : ""}
  </small>`;
}

function celulaValidadeConta(c, tipo) {
  const s = seloValidade(c.data_fim);
  const periodo = c.data_fim ? `<br><small style="color:#666">${dataBR(c.data_inicio)} → ${dataBR(c.data_fim)}</small>` : "";
  const id = tipo === "nt" ? c.conta_id : c.id;
  return s.html + periodo + botoesValidade(`data-tipo="${tipo}" data-conta="${esc(id)}"`, "validadeContaBtn");
}

// ---------- diálogo: renovar / definir datas ----------
function dialogoValidade({ titulo, inicio, fim, modo, valorSugerido }) {
  let dlg = $("dlgValidade");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "dlgValidade";
    dlg.innerHTML = `
      <h3 id="dvTitulo" style="margin:0 0 4px;font-size:15px"></h3>
      <div id="dvSub" style="font-size:12px;color:#666;margin-bottom:10px"></div>
      <label>Início do acesso</label><input id="dvInicio" type="date">
      <label>Período</label>
      <select id="dvPeriodo">
        <option value="30:d">30 dias</option><option value="3:m">3 meses</option>
        <option value="6:m">6 meses</option><option value="12:m">12 meses (anual)</option>
        <option value="livre">Escolher a data final</option><option value="sem">Sem vencimento</option>
      </select>
      <label>Acesso vale até (inclusive)</label><input id="dvFim" type="date">
      <div id="dvPagtoBox" style="margin-top:6px;padding-top:8px;border-top:1px dashed #e4dbe8">
        <label>Registrar no histórico de contratos</label>
        <select id="dvPagto">
          <option value="pago">✅ Pago (gera recibo)</option>
          <option value="receber">⏳ A receber</option>
          <option value="nao">Não registrar</option>
        </select>
        <div style="display:flex;gap:8px">
          <div style="flex:1"><label>Valor (R$)</label><input id="dvValor" type="number" min="0" step="0.01" placeholder="999,00"></div>
          <div style="flex:1"><label>Forma</label><select id="dvForma"><option>Pix</option><option>Boleto</option><option>Cartão</option><option>Transferência</option><option>Dinheiro</option></select></div>
        </div>
      </div>
      <div id="dvMsg" class="msg"></div>
      <div class="btns" style="margin-top:12px">
        <button id="dvSalvar">💾 Salvar</button>
        <button id="dvCancelar" class="ghost">Cancelar</button>
      </div>`;
    document.body.appendChild(dlg);
  }
  const ini = $("dvInicio"), per = $("dvPeriodo"), fimEl = $("dvFim"), msg = $("dvMsg");
  const hoje = hojeBR();
  const vencido = fim && fim < hoje;
  // Renovar: soma a partir do fim atual (não perde dias já pagos); se já
  // venceu, recomeça hoje. Datas: soma a partir do início.
  const base = () => modo === "renovar" ? (fim && !vencido ? fim : hoje) : (ini.value || hoje);
  const recalcular = () => {
    if (per.value === "sem") { fimEl.value = ""; fimEl.disabled = true; return; }
    fimEl.disabled = false;
    if (per.value !== "livre") fimEl.value = somarPeriodo(base(), per.value);
  };
  $("dvTitulo").textContent = (modo === "renovar" ? "🔄 Renovar — " : "📅 Validade — ") + titulo;
  $("dvSub").textContent = fim
    ? `Hoje: ${vencido ? "venceu em" : "vale até"} ${dataBR(fim)}.` + (modo === "renovar" ? (vencido ? " A renovação conta a partir de hoje." : " A renovação soma a partir dessa data.") : "")
    : "Hoje: sem vencimento.";
  ini.value = modo === "renovar" && (vencido || !inicio) ? hoje : (inicio || hoje);
  ini.disabled = modo === "renovar";
  per.value = modo === "editar" && !fim ? "sem" : (modo === "editar" ? "livre" : "30:d");
  fimEl.value = fim || "";
  msg.textContent = "";
  // valor/pagamento: só faz sentido na renovação; sugere o valor do último contrato
  const pagtoBox = $("dvPagtoBox"), pagto = $("dvPagto"), valorEl = $("dvValor");
  pagtoBox.classList.toggle("hide", modo !== "renovar" || !VALIDADE_PODE_EDITAR);
  pagto.value = "pago";
  valorEl.value = valorSugerido != null ? valorSugerido : "";
  $("dvForma").value = "Pix";
  if (modo === "renovar") recalcular(); else { fimEl.disabled = per.value === "sem"; }
  per.onchange = recalcular;
  ini.onchange = () => { if (per.value !== "livre") recalcular(); };
  fimEl.oninput = () => { per.value = "livre"; };

  return new Promise(resolve => {
    $("dvCancelar").onclick = () => { dlg.close(); resolve(null); };
    dlg.onclose = () => resolve(null);
    $("dvSalvar").onclick = () => {
      const novoIni = ini.value || hoje;
      const novoFim = per.value === "sem" ? null : (fimEl.value || null);
      if (per.value !== "sem" && !novoFim) { msg.textContent = "❌ Escolha a data final (ou \"Sem vencimento\")."; return; }
      if (novoFim && novoFim < novoIni) { msg.textContent = "❌ A data final não pode ser antes do início."; return; }
      if (novoFim && novoFim < hoje && !confirm(`A data final (${dataBR(novoFim)}) já passou — o acesso será bloqueado agora. Continuar?`)) return;
      const registrar = modo === "renovar" && !pagtoBox.classList.contains("hide") && pagto.value !== "nao";
      if (registrar && !(Number(valorEl.value) > 0) && !confirm("Registrar o contrato sem valor?")) return;
      dlg.onclose = null;
      dlg.close();
      resolve({ inicio: novoIni, fim: novoFim,
        contrato: registrar ? { valor: valorEl.value || null, forma_pagamento: $("dvForma").value, pago_em: pagto.value === "pago" ? hoje : null } : null });
    };
    dlg.showModal();
  });
}

async function editarValidadeOperador(login, modo) {
  const v = VALIDADE_OPER[login] || {};
  const u = USUARIOS_COLETOR_CACHE.find(x => x.login === login) || {};
  const r = await dialogoValidade({ titulo: u.nome_operador || login, inicio: v.acesso_inicio, fim: v.acesso_fim, modo,
    valorSugerido: ultimoValor("operador", login) });
  if (!r) return;
  try {
    const resp = await rpc("rpc_admin_definir_validade", { p_admin_password: ADMIN_PASS, p_login: login, p_inicio: r.inicio, p_fim: r.fim });
    if (!resp.ok) { alert("❌ " + resp.error); return; }
    if (r.contrato) await registrarContrato({ ...r.contrato, cliente_tipo: "operador", cliente_id: login,
      cliente_nome: u.nome_operador || login, inicio: renovacaoInicio(v.acesso_fim, r.inicio), fim: r.fim });
    await loadUsuarios();
  } catch (e) {
    alert("❌ " + e.message);
  }
}

async function editarValidadeConta(tipo, contaId, modo) {
  const cache = tipo === "nt" ? CONTAS_CACHE : CONTAS_RHI_CACHE;
  const c = cache.find(x => String(tipo === "nt" ? x.conta_id : x.id) === String(contaId));
  if (!c) return;
  const fimAtual = c.data_fim ? String(c.data_fim).slice(0, 10) : null;
  const iniAtual = c.data_inicio ? String(c.data_inicio).slice(0, 10) : null;
  const tipoContrato = tipo === "nt" ? "empresa_nt" : "empresa_rhi";
  const r = await dialogoValidade({ titulo: c.nome_conta || c.nome_empresa || contaId, inicio: iniAtual, fim: fimAtual, modo,
    valorSugerido: ultimoValor(tipoContrato, contaId) });
  if (!r) return;
  const payload = { acao: "editar_conta", conta_id: contaId, data_inicio: r.inicio, data_fim: r.fim };
  // Empresa que caiu por vencimento volta a ficar ATIVA quando a nova data
  // ainda vale. Desativada à mão (sem estar vencida) continua desativada.
  const caiuPorVencimento = String(c.status || "").toUpperCase() !== "ATIVA" && fimAtual && fimAtual < hojeBR();
  if (caiuPorVencimento && (!r.fim || r.fim >= hojeBR())) payload.status = "ATIVA";
  try {
    if (tipo === "nt") { await apiContas(payload); }
    else { await apiContasRhi(payload); }
    if (r.contrato) await registrarContrato({ ...r.contrato, cliente_tipo: tipoContrato, cliente_id: String(contaId),
      cliente_nome: c.nome_conta || c.nome_empresa || contaId, inicio: renovacaoInicio(fimAtual, r.inicio), fim: r.fim });
    if (tipo === "nt") await loadContasPlataforma(); else await loadContasRhi();
  } catch (e) {
    alert("❌ " + e.message);
  }
}

// ---------- filtros com horário que não rodaram hoje (SQL COLETA_1) ----------
let FILTROS_ATRASADOS = [];
async function loadFiltrosAtrasados() {
  try {
    const r = await rpc("rpc_admin_filtros_atrasados", { p_admin_password: ADMIN_PASS });
    FILTROS_ATRASADOS = (r && r.ok && r.filtros) || [];
  } catch (e) {
    FILTROS_ATRASADOS = []; // sem o SQL ainda: só não mostra o aviso
  }
}
function abrirFiltrosDoOperador(login) {
  document.querySelector('[data-tab="tabOperadores"]')?.click();
  const row = document.querySelector(`.filtrosRow[data-login-row="${CSS.escape(login)}"]`);
  if (row && row.classList.contains("hide")) toggleFiltrosPanel(login);
  setTimeout(() => (row || $("listaUsuarios"))?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
}

// ---------- aviso no topo: vence em até 3 dias ou já venceu ----------
function renderAvisosValidade() {
  const box = $("avisosValidade");
  if (!box) return;
  const itens = [];
  const add = (fim, nome, onde, abrir, cliente) => {
    const s = seloValidade(fim);
    if (s.nivel !== "logo" && s.nivel !== "vencido") return;
    if (s.nivel === "vencido" && s.dias < -30) return; // vencido há mais de 30 dias: já não é novidade
    itens.push({ dias: s.dias, html: `${s.html} <b>${esc(nome)}</b> <small style="color:#666">${onde} · até ${dataBR(fim)}</small>`, abrir, cliente: { ...cliente, nome, fim } });
  };
  USUARIOS_COLETOR_CACHE.forEach(u => {
    const v = VALIDADE_OPER[u.login];
    if (v && v.acesso_fim) add(v.acesso_fim, u.nome_operador || u.login, "operador da extensão", () => editarValidadeOperador(u.login, "renovar"), { tipo: "operador", id: u.login });
  });
  CONTAS_CACHE.forEach(c => { if (c.data_fim) add(String(c.data_fim).slice(0, 10), c.nome_conta || c.conta_id, "empresa · Novos Talentos", () => editarValidadeConta("nt", c.conta_id, "renovar"), { tipo: "empresa_nt", id: c.conta_id }); });
  CONTAS_RHI_CACHE.forEach(c => { if (c.data_fim) add(String(c.data_fim).slice(0, 10), c.nome_empresa || c.id, "empresa · Corretores CRECI", () => editarValidadeConta("rhi", c.id, "renovar"), { tipo: "empresa_rhi", id: c.id }); });
  itens.sort((a, b) => a.dias - b.dias);
  const filtros = FILTROS_ATRASADOS.map(f => {
    const ult = f.ultima_coleta ? new Date(f.ultima_coleta).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca";
    const oque = f.motivo === "erro"
      ? `<span class="selo vencido">⚠️ Rodou com erro</span>`
      : `<span class="selo logo">⏰ Não rodou hoje</span>`;
    const para = f.destino_login ? ` → ${esc(f.destino_login)}` : "";
    const detalhe = f.motivo === "erro" ? esc(String(f.ultimo_erro || "").slice(0, 120)) : `última coleta: ${ult}`;
    return { html: `${oque} <b>${esc(f.nome_operador || f.login)}</b> <small style="color:#666">filtro das ${esc(f.horario)}${para} · ${detalhe}</small>`, login: f.login };
  });
  const total = itens.length + filtros.length;
  box.classList.toggle("hide", !total);
  if (!total) { box.innerHTML = ""; return; }
  box.innerHTML = `<h3 style="margin:0 0 6px;font-size:14px">⏳ Avisos (${total})</h3>`;
  if (filtros.length) {
    const h = document.createElement("small");
    h.style.cssText = "display:block;color:#92400e;margin-top:4px";
    h.textContent = "Filtros com horário que não coletaram hoje — confira se o Chrome do operador está aberto, com a Catho logada.";
    box.appendChild(h);
    filtros.forEach(f => {
      const d = document.createElement("div");
      d.className = "item";
      d.innerHTML = f.html;
      const b = document.createElement("button");
      b.textContent = "📋 Ver filtro";
      b.className = "ghost";
      b.style.cssText = "padding:3px 8px;font-size:11px;margin-left:auto";
      b.addEventListener("click", () => abrirFiltrosDoOperador(f.login));
      d.appendChild(b);
      box.appendChild(d);
    });
  }
  if (itens.length) {
    const h = document.createElement("small");
    h.style.cssText = "display:block;color:#92400e;margin-top:8px";
    h.textContent = "Acessos vencendo — sem renovação, o bloqueio é automático no dia seguinte ao vencimento.";
    box.appendChild(h);
  }
  itens.forEach(it => {
    const d = document.createElement("div");
    d.className = "item";
    d.innerHTML = it.html;
    if (VALIDADE_PODE_EDITAR) {
      const m = document.createElement("button");
      m.textContent = "📋 Mensagem";
      m.className = "ghost";
      m.title = "Copia a mensagem de renovação para colar no WhatsApp/e-mail do cliente";
      m.style.cssText = "padding:3px 8px;font-size:11px;margin-left:auto";
      m.addEventListener("click", () => copiarMensagemRenovacao(it.cliente, m));
      d.appendChild(m);
      const b = document.createElement("button");
      b.textContent = "🔄 Renovar";
      b.style.cssText = "padding:3px 8px;font-size:11px";
      b.addEventListener("click", it.abrir);
      d.appendChild(b);
    }
    box.appendChild(d);
  });
}

// Se já tinha sessão de admin aberta (mesma aba), pula a tela de login.
if (ADMIN_PASS) {
  fazerLogin(ADMIN_PASS).catch(() => {});
}

// ===== Contratos e pagamentos (SQL CONTRATOS_1) =====
// Registro de cada renovação (período, valor, pago/a receber), recibo e a
// mensagem de renovação pronta para o cliente. Só o super-admin vê.
let CONTRATOS_CACHE = [];
let EMITENTE = null;
const SERVICO_POR_TIPO = {
  operador: "Extensão RH IMOB Aceleradora",
  empresa_nt: "Plataforma Novos Talentos",
  empresa_rhi: "Banco de Corretores CRECI"
};
const brl = (v) => v == null || v === "" ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function ultimoValor(tipo, id) {
  const c = CONTRATOS_CACHE.find(x => x.cliente_tipo === tipo && String(x.cliente_id) === String(id) && x.valor != null);
  return c ? Number(c.valor) : null;
}
// período pago desta renovação: emenda no fim anterior (se ainda valia) ou começa hoje
function renovacaoInicio(fimAntigo, inicioDialogo) {
  const hoje = hojeBR();
  if (fimAntigo && fimAntigo >= hoje) return somarPeriodo(fimAntigo, "1:d");
  return inicioDialogo && inicioDialogo >= hoje ? inicioDialogo : hoje;
}

async function registrarContrato(dados) {
  try {
    const r = await rpc("rpc_admin_registrar_contrato", { p_admin_password: ADMIN_PASS,
      p_dados: { ...dados, servico: SERVICO_POR_TIPO[dados.cliente_tipo] || "" } });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    await loadContratos();
    if (dados.pago_em && confirm("✅ Renovado e registrado como pago.\n\nAbrir o recibo agora?")) abrirRecibo(r.id);
  } catch (e) {
    alert("⚠️ A validade foi salva, mas o contrato não entrou no histórico: " +
      (/rpc_admin_registrar_contrato|function|404/i.test(e.message) ? "falta rodar o SQL CONTRATOS_1." : e.message));
  }
}

function abrirRecibo(id) {
  window.open(`recibo.html?id=${encodeURIComponent(id)}`, "_blank"); // sem noopener: leva a sessão de admin
}

async function loadContratos() {
  const tbody = $("listaContratos");
  if (!tbody) return;
  const card = $("cardContratos");
  const superAdmin = CURRENT_ADMIN && !CURRENT_ADMIN.conta_id_plataforma && CURRENT_ADMIN.nivel !== "agendamentos";
  if (card) card.classList.toggle("hide", !superAdmin);
  if (!superAdmin) return;
  try {
    const [r, e] = await Promise.all([
      rpc("rpc_admin_listar_contratos", { p_admin_password: ADMIN_PASS }),
      EMITENTE ? Promise.resolve(null) : rpc("rpc_admin_emitente", { p_admin_password: ADMIN_PASS }).catch(() => null)
    ]);
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    CONTRATOS_CACHE = r.contratos || [];
    if (e && e.ok) EMITENTE = e.emitente;
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6"><small>${/rpc_admin_listar_contratos|function|404/i.test(err.message) ? "Falta rodar o SQL CONTRATOS_1 no Supabase do Coletor." : esc(err.message)}</small></td></tr>`;
    return;
  }
  renderContratos();
}

function renderContratos() {
  const tbody = $("listaContratos");
  const mes = hojeBR().slice(0, 7);
  const recebidoMes = CONTRATOS_CACHE.filter(c => c.pago_em && String(c.pago_em).slice(0, 7) === mes).reduce((t, c) => t + Number(c.valor || 0), 0);
  const aReceber = CONTRATOS_CACHE.filter(c => !c.pago_em);
  const totalReceber = aReceber.reduce((t, c) => t + Number(c.valor || 0), 0);
  const resumo = $("contratosResumo");
  if (resumo) resumo.innerHTML = `<span class="selo ok">💵 Recebido no mês: ${brl(recebidoMes)}</span> `
    + `<span class="selo ${aReceber.length ? "logo" : "sem"}">⏳ A receber: ${brl(totalReceber)} (${aReceber.length})</span>`;
  if (!CONTRATOS_CACHE.length) {
    tbody.innerHTML = '<tr><td colspan="6"><small>Nenhum contrato registrado ainda. Eles entram aqui quando você usa 🔄 Renovar com "Pago" ou "A receber".</small></td></tr>';
    return;
  }
  tbody.innerHTML = CONTRATOS_CACHE.map(c => `
    <tr>
      <td><b>${esc(c.cliente_nome || c.cliente_id)}</b><br><small>${esc(c.cliente_tipo === "operador" ? c.cliente_id : (c.cliente_tipo === "empresa_nt" ? "empresa · Novos Talentos" : "empresa · CRECI"))}</small></td>
      <td><small>${esc(c.servico || "")}</small></td>
      <td>${dataBR(c.inicio)} → ${c.fim ? dataBR(c.fim) : "sem vencimento"}</td>
      <td><b>${brl(c.valor)}</b></td>
      <td>${c.pago_em ? `<span class="selo ok">✅ Pago ${dataBR(c.pago_em)}</span><br><small>${esc(c.forma_pagamento || "")}</small>`
                      : `<span class="selo logo">⏳ A receber</span>`}</td>
      <td style="white-space:nowrap">
        ${c.pago_em ? `<button class="ghost reciboBtn" data-id="${c.id}" style="padding:4px 8px;font-size:11px">🧾 Recibo</button>`
                    : `<button class="secondary pagoBtn" data-id="${c.id}" style="padding:4px 8px;font-size:11px">✅ Marcar pago</button>`}
        <button class="danger excluirContratoBtn" data-id="${c.id}" style="padding:4px 8px;font-size:11px">Excluir</button>
      </td>
    </tr>`).join("");

  tbody.querySelectorAll(".reciboBtn").forEach(b => b.addEventListener("click", () => abrirRecibo(b.dataset.id)));
  tbody.querySelectorAll(".pagoBtn").forEach(b => b.addEventListener("click", async () => {
    const forma = prompt("Forma de pagamento:", "Pix");
    if (forma === null) return;
    b.disabled = true;
    try {
      const r = await rpc("rpc_admin_atualizar_contrato", { p_admin_password: ADMIN_PASS, p_id: Number(b.dataset.id), p_dados: { pago_em: hojeBR(), forma_pagamento: forma || "Pix" } });
      if (!r.ok) throw new Error(r.error || "não atualizou");
      await loadContratos();
      if (confirm("✅ Marcado como pago. Abrir o recibo?")) abrirRecibo(b.dataset.id);
    } catch (e) { alert("❌ " + e.message); b.disabled = false; }
  }));
  tbody.querySelectorAll(".excluirContratoBtn").forEach(b => b.addEventListener("click", async () => {
    if (!confirm("Excluir este registro do histórico? (A validade do acesso não muda.)")) return;
    b.disabled = true;
    try {
      const r = await rpc("rpc_admin_atualizar_contrato", { p_admin_password: ADMIN_PASS, p_id: Number(b.dataset.id), p_dados: { excluir: true } });
      if (!r.ok) throw new Error(r.error || "não excluiu");
      await loadContratos();
    } catch (e) { alert("❌ " + e.message); b.disabled = false; }
  }));
}

// Mensagem de renovação pronta para colar no WhatsApp/e-mail do cliente
async function copiarMensagemRenovacao(cliente, btn) {
  if (!EMITENTE) await loadContratos();
  const servico = SERVICO_POR_TIPO[cliente.tipo] || "nossa plataforma";
  const dias = diasAte(cliente.fim);
  const quando = dias < 0 ? `venceu em ${dataBR(cliente.fim)}`
    : dias === 0 ? `vence hoje (${dataBR(cliente.fim)})`
    : `vence em ${dias} dia${dias > 1 ? "s" : ""} (${dataBR(cliente.fim)})`;
  const ult = CONTRATOS_CACHE.find(x => x.cliente_tipo === cliente.tipo && String(x.cliente_id) === String(cliente.id) && x.valor != null);
  const linhas = [
    `Olá, ${cliente.nome}! Tudo bem?`,
    ``,
    `Seu acesso à ${servico} ${quando}.`,
    dias < 0 ? `Para voltar a usar, é só renovar.` : `Para continuar sem interrupção, é só renovar.`
  ];
  if (ult) {
    const meses = ult.inicio && ult.fim ? Math.round(diasEntreDatas(ult.inicio, ult.fim) / 30) : 0;
    linhas.push(`Valor da renovação${meses >= 1 ? ` (${meses === 12 ? "anual" : meses + (meses > 1 ? " meses" : " mês")})` : ""}: ${brl(ult.valor)}.`);
  }
  if (EMITENTE && EMITENTE.pix) linhas.push(``, `Pagamento via Pix: ${EMITENTE.pix}`);
  linhas.push(``, `Assim que o pagamento for confirmado, eu renovo o acesso e envio o recibo.`, `Qualquer dúvida, estou à disposição.`, ``, (EMITENTE && EMITENTE.assinatura) || "RH IMOB");
  const texto = linhas.join("\n");
  try {
    await navigator.clipboard.writeText(texto);
    const antes = btn.textContent;
    btn.textContent = "✅ Copiada";
    setTimeout(() => { btn.textContent = antes; }, 2000);
  } catch (_) {
    prompt("Copie a mensagem:", texto);
  }
}
function diasEntreDatas(a, b) {
  return Math.round((Date.parse(String(b).slice(0, 10) + "T00:00:00Z") - Date.parse(String(a).slice(0, 10) + "T00:00:00Z")) / 86400000);
}

// ===== Ranking de mensagens (SQL RANKING_1) =====
function preencherOperadoresRanking() {
  const sel = $("rkLogin");
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '<option value="">Todos</option>' + USUARIOS_COLETOR_CACHE
    .map(u => `<option value="${esc(u.login)}">${esc(u.nome_operador || u.login)}</option>`).join("");
  sel.value = atual;
}
async function loadRanking() {
  const tbody = $("listaRanking");
  tbody.innerHTML = '<tr><td colspan="5"><small>Calculando...</small></td></tr>';
  try {
    const r = await rpc("rpc_admin_ranking_mensagens", { p_admin_password: ADMIN_PASS, p_login: $("rkLogin").value || null,
      p_dias: Number($("rkDias").value), p_min: Number($("rkMin").value) });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    const lista = r.modelos || [];
    if (!lista.length) {
      tbody.innerHTML = `<tr><td colspan="5"><small>Nenhuma mensagem com pelo menos ${r.minimo} envios no período. Diminua o mínimo ou aumente o período.</small></td></tr>`;
      return;
    }
    const maxAg = Math.max(0.1, ...lista.map(m => m.taxa_agendamento));
    const maxResp = Math.max(0.1, ...lista.map(m => m.taxa_resposta));
    const barra = (v, max, cor) => `<div style="height:6px;border-radius:3px;background:#f1ecf4;margin-top:4px;width:120px"><div style="height:6px;border-radius:3px;background:${cor};width:${Math.round(v / max * 100)}%"></div></div>`;
    tbody.innerHTML = lista.map((m, i) => `
      <tr>
        <td style="font-weight:800;color:${i === 0 ? "#b45309" : "#6b5a72"}">${i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}</td>
        <td style="max-width:520px"><div style="white-space:pre-wrap;font-size:12px;line-height:1.45;max-height:4.4em;overflow:hidden" class="rkTexto">${esc(m.modelo)}</div>
          <button class="ghost rkVer" style="padding:2px 6px;font-size:10px;margin-top:3px">ver inteira</button>
          <button class="ghost rkCopiar" style="padding:2px 6px;font-size:10px;margin-top:3px">📋 copiar</button>
          ${m.operadores > 1 ? `<small style="margin-left:4px">${m.operadores} operadores</small>` : ""}</td>
        <td><b>${m.enviados}</b></td>
        <td><b>${m.taxa_resposta}%</b> <small>(${m.responderam})</small>${barra(m.taxa_resposta, maxResp, "#6C0070")}</td>
        <td><b>${m.taxa_agendamento}%</b> <small>(${m.agendaram})</small>${barra(m.taxa_agendamento, maxAg, "#F89A45")}</td>
      </tr>`).join("");
    tbody.querySelectorAll(".rkVer").forEach(b => b.addEventListener("click", () => {
      const t = b.parentElement.querySelector(".rkTexto");
      const aberto = t.style.maxHeight === "none";
      t.style.maxHeight = aberto ? "4.4em" : "none";
      b.textContent = aberto ? "ver inteira" : "recolher";
    }));
    tbody.querySelectorAll(".rkCopiar").forEach((b, i) => b.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(lista[i].modelo); b.textContent = "✅ copiada"; setTimeout(() => { b.textContent = "📋 copiar"; }, 1500); }
      catch (_) { prompt("Copie a mensagem:", lista[i].modelo); }
    }));
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="5"><small>${/rpc_admin_ranking_mensagens|function|404/i.test(e.message) ? "Falta rodar o SQL RANKING_1 no Supabase do Coletor." : esc(e.message)}</small></td></tr>`;
  }
}
$("btnRanking")?.addEventListener("click", loadRanking);

// ===== Base qualificada (zona e tipo marcados na bolha — SQL QUALI_1) =====
const BQ_ZONA = { NORTE: "Norte", SUL: "Sul", LESTE: "Leste", OESTE: "Oeste", CENTRO: "Centro" };
const BQ_TIPO = { CORRETOR: "Corretor", IMOBILIARIA: "Imobiliária", GERENTE: "Gerente de vendas", ADVOGADO: "Advogado", ARQUITETO: "Arquiteto", ENGENHEIRO: "Engenheiro", PARCERIA: "Parceria", OUTRO: "Outro" };

// ===== Chips da bolha (SQL CHIPS_1): o admin cria, renomeia, ordena e esconde =====
let CH = { empresa: "*", herdado: false, chips: [], empresas: [], geral: false, sujo: false };
async function loadChips(empresa) {
  const card = $("cardChips");
  if (!card) return;
  let d;
  try { d = await rpc("rpc_admin_chips", { p_admin_password: ADMIN_PASS, p_empresa: empresa || CH.empresa || "*" }); } catch (_) { return; }
  if (!d || !d.ok) return;                      // banco sem o CHIPS_1: o card fica escondido
  // nomes dos chips na base qualificada (inclui os escondidos e os de cada empresa)
  const rot = d.rotulos || {};
  (d.chips || []).forEach(c => { if (c.grupo !== "ACAO") rot[c.codigo] = c.rotulo; }); // chips de ação não são zona nem tipo
  const ZON = new Set((d.chips || []).filter(c => c.grupo === "ZONA").map(c => c.codigo));
  Object.keys(rot).forEach(k => { if (ZON.has(k) || BQ_ZONA[k]) BQ_ZONA[k] = rot[k]; else BQ_TIPO[k] = rot[k]; });
  chFiltrosBq(d.chips || []);
  if (!d.pode_editar) { card.classList.add("hide"); return; }
  CH = { empresa: d.empresa, herdado: !!d.herdado, chips: (d.chips || []).map(c => ({ ...c })), empresas: d.empresas || [], geral: !!d.geral, sujo: false };
  card.classList.remove("hide");
  chRender();
}
// Filtros da base qualificada com os chips visíveis (mais o que já estiver escolhido)
function chFiltrosBq(chips) {
  const monta = (id, grupo, todos) => {
    const el = $(id); if (!el) return;
    const atual = el.value;
    const lista = chips.filter(c => c.grupo === grupo && (c.ativo || c.codigo === atual));
    if (!lista.length) return;
    el.innerHTML = `<option value="">${todos}</option>` + lista.map(c => `<option value="${esc(c.codigo)}">${esc(c.rotulo)}${c.ativo ? "" : " (escondido)"}</option>`).join("");
    el.value = atual;
  };
  monta("bqZona", "ZONA", "Todas");
  monta("bqTipo", "TIPO", "Todos");
}
function chRender() {
  const box = $("chEmpresaBox");
  if (CH.geral && CH.empresas.length) {
    box.style.display = "flex";
    $("chEmpresa").innerHTML = `<option value="*">Padrão (todas as empresas)</option>` +
      CH.empresas.map(e => `<option value="${esc(e.id)}">${esc(nomeDaConta(e.id) || e.id)}${e.propria ? " · lista própria" : ""}</option>`).join("");
    $("chEmpresa").value = CH.empresa;
  } else box.style.display = "none";
  $("btnChipsPadrao").style.display = CH.empresa !== "*" && !CH.herdado ? "" : "none";
  $("chAviso").textContent = CH.empresa === "*"
    ? "Lista padrão: vale para toda empresa que não tem lista própria."
    : CH.herdado ? "Esta empresa usa a lista padrão. Ao salvar, ela passa a ter a lista própria." : "Esta empresa tem a lista própria.";
  const grupo = (g, titulo) => {
    const itens = CH.chips.map((c, i) => ({ c, i })).filter(x => x.c.grupo === g);
    const nAtivos = itens.filter(x => x.c.ativo).length;
    const todosOn = itens.length > 0 && nAtivos === itens.length;
    return `<div style="flex:1;min-width:260px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <b style="font-size:13px">${titulo}</b>
        <label style="font-size:11px;display:flex;align-items:center;gap:4px;margin:0;color:#555" title="Liga ou desliga de uma vez todos os chips deste grupo na bolha dos operadores">
          <input type="checkbox" style="width:auto;margin:0" data-ch-todos="${g}" ${todosOn ? "checked" : ""}> todos na bolha
        </label>
      </div>
      <table style="margin-top:4px"><tbody>${itens.map(({ c, i }, k) => `<tr style="${c.ativo ? "" : "opacity:.5"}">
        <td style="width:52px;white-space:nowrap"><button class="ghost" data-ch-sobe="${i}" ${k ? "" : "disabled"} title="Subir" style="padding:2px 6px">▲</button><button class="ghost" data-ch-desce="${i}" ${k < itens.length - 1 ? "" : "disabled"} title="Descer" style="padding:2px 6px">▼</button></td>
        <td><input data-ch-rot="${i}" value="${esc(c.rotulo)}" maxlength="40" style="width:100%"></td>
        <td style="white-space:nowrap"><label style="font-size:12px;display:flex;align-items:center;gap:4px;margin:0"><input type="checkbox" style="width:auto;margin:0" data-ch-ativo="${i}" ${c.ativo ? "checked" : ""}> na bolha</label></td>
      </tr>`).join("")}</tbody></table>
      <button class="ghost" data-ch-novo="${g}" style="margin-top:6px">＋ Novo chip</button></div>`;
  };
  // Chips de ação (SQL CHIPS_2): 🧲 Contratando e 🚫 Nº inválido. Fixos — só
  // dá para mostrar ou esconder na bolha. Banco sem o CHIPS_2 não manda o
  // grupo e o bloco nem aparece.
  const acoes = () => {
    const itens = CH.chips.map((c, i) => ({ c, i })).filter(x => x.c.grupo === "ACAO");
    if (!itens.length) return "";
    const todosOn = itens.every(x => x.c.ativo);
    return `<div style="flex:1;min-width:220px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <b style="font-size:13px">Chips de ação</b>
        <label style="font-size:11px;display:flex;align-items:center;gap:4px;margin:0;color:#555" title="Liga ou desliga os dois de uma vez">
          <input type="checkbox" style="width:auto;margin:0" data-ch-todos="ACAO" ${todosOn ? "checked" : ""}> todos na bolha
        </label>
      </div>
      <table style="margin-top:4px"><tbody>${itens.map(({ c, i }) => `<tr style="${c.ativo ? "" : "opacity:.5"}">
        <td>${esc(c.rotulo)}</td>
        <td style="white-space:nowrap"><label style="font-size:12px;display:flex;align-items:center;gap:4px;margin:0"><input type="checkbox" style="width:auto;margin:0" data-ch-ativo="${i}" ${c.ativo ? "checked" : ""}> na bolha</label></td>
      </tr>`).join("")}</tbody></table>
      <small style="color:#777">Fazem ações especiais (marcar empresa contratando / número errado). Não dá para renomear; só mostrar ou esconder.</small></div>`;
  };
  $("chListas").innerHTML = grupo("ZONA", "Zona / região") + grupo("TIPO", "Tipo de profissional") + acoes();
  $("btnChipsSalvar").disabled = !CH.sujo;
  const L = $("chListas"), suja = () => { CH.sujo = true; $("btnChipsSalvar").disabled = false; $("chMsg").textContent = "Alterações não salvas"; };
  const troca = (i, dir) => {
    const g = CH.chips[i].grupo, idx = CH.chips.map((c, j) => c.grupo === g ? j : -1).filter(j => j >= 0);
    const j = idx[idx.indexOf(i) + dir];
    if (j == null) return;
    [CH.chips[i], CH.chips[j]] = [CH.chips[j], CH.chips[i]];
    suja(); chRender();
  };
  L.querySelectorAll("[data-ch-sobe]").forEach(b => b.addEventListener("click", () => troca(+b.dataset.chSobe, -1)));
  L.querySelectorAll("[data-ch-desce]").forEach(b => b.addEventListener("click", () => troca(+b.dataset.chDesce, 1)));
  L.querySelectorAll("[data-ch-rot]").forEach(inp => inp.addEventListener("input", () => { CH.chips[+inp.dataset.chRot].rotulo = inp.value; suja(); }));
  L.querySelectorAll("[data-ch-ativo]").forEach(cb => cb.addEventListener("change", () => { CH.chips[+cb.dataset.chAtivo].ativo = cb.checked; suja(); chRender(); }));
  // Mestre do grupo: liga/desliga todos os chips do grupo de uma vez. Fica
  // "meio marcado" (indeterminate) quando só parte está ativa.
  L.querySelectorAll("[data-ch-todos]").forEach(cb => {
    const g = cb.dataset.chTodos;
    const itens = CH.chips.filter(c => c.grupo === g);
    const n = itens.filter(c => c.ativo).length;
    cb.indeterminate = n > 0 && n < itens.length;
    cb.addEventListener("change", () => { const on = cb.checked; CH.chips.forEach(c => { if (c.grupo === g) c.ativo = on; }); suja(); chRender(); });
  });
  L.querySelectorAll("[data-ch-novo]").forEach(b => b.addEventListener("click", () => {
    const nome = (prompt(b.dataset.chNovo === "ZONA" ? "Nome da zona ou região (ex.: Campolim):" : "Nome do tipo (ex.: 🏗️ Construtora):") || "").trim();
    if (!nome) return;
    if (CH.chips.some(c => c.rotulo.trim().toLowerCase() === nome.toLowerCase())) { alert("Já existe um chip com esse nome."); return; }
    CH.chips.push({ codigo: "", grupo: b.dataset.chNovo, rotulo: nome, ativo: true });
    suja(); chRender();
  }));
}
$("chEmpresa")?.addEventListener("change", () => {
  if (CH.sujo && !confirm("Descartar as alterações não salvas?")) { $("chEmpresa").value = CH.empresa; return; }
  loadChips($("chEmpresa").value);
});
$("btnChipsSalvar")?.addEventListener("click", async () => {
  if (CH.chips.some(c => !String(c.rotulo || "").trim())) { alert("Todo chip precisa de um nome."); return; }
  const b = $("btnChipsSalvar"); b.disabled = true; $("chMsg").textContent = "Salvando...";
  try {
    const d = await rpc("rpc_admin_chips_salvar", { p_admin_password: ADMIN_PASS, p_empresa: CH.empresa,
      p_chips: CH.chips.map(c => ({ codigo: c.codigo || null, grupo: c.grupo, rotulo: c.rotulo.trim(), ativo: !!c.ativo })) });
    if (!d || !d.ok) throw new Error((d && d.error) || "Não consegui salvar");
    await loadChips(CH.empresa);
    $("chMsg").textContent = "✅ Salvo. Os operadores veem em até 5 minutos.";
  } catch (e) { $("chMsg").textContent = "❌ " + e.message; b.disabled = false; }
});
$("btnChipsPadrao")?.addEventListener("click", async () => {
  if (!confirm("Esta empresa volta a usar a lista padrão, e a lista própria dela é apagada. Continuar?")) return;
  const d = await rpc("rpc_admin_chips_usar_padrao", { p_admin_password: ADMIN_PASS, p_empresa: CH.empresa });
  if (!d || !d.ok) { alert((d && d.error) || "Não consegui"); return; }
  loadChips(CH.empresa);
});
let BQ_LINHAS = [];
const BQ_POR_PAGINA = 100;
let BQ_FILTROS = null, BQ_TOTAL = 0, BQ_PAGINA = 0;
const bqData = (iso) => iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
function bqFiltrosTela() {
  return { cidade: $("bqCidade").value, zona: $("bqZona").value, tipo: $("bqTipo").value,
    nao_abordado_dias: $("bqDias").value, busca: $("bqBusca").value.trim() };
}
function bqRenderPaginas() {
  const box = $("bqPaginas");
  const paginas = Math.ceil(BQ_TOTAL / BQ_POR_PAGINA);
  if (paginas <= 1) { box.innerHTML = ""; return; }
  box.innerHTML = `<button class="ghost" id="bqAnt" ${BQ_PAGINA === 0 ? "disabled" : ""}>◀ Anterior</button>
    <small>Página <b>${BQ_PAGINA + 1}</b> de ${paginas}</small>
    <button class="ghost" id="bqProx" ${BQ_PAGINA >= paginas - 1 ? "disabled" : ""}>Próxima ▶</button>`;
  $("bqAnt").addEventListener("click", () => loadBaseQualificada(BQ_PAGINA - 1));
  $("bqProx").addEventListener("click", () => loadBaseQualificada(BQ_PAGINA + 1));
}
function bqPreencherDestinos() {
  // mesma lista de operadores do painel (já respeita a empresa do admin)
  const dest = $("bqDestino");
  if (!dest) return;
  const atual = dest.value;
  dest.innerHTML = '<option value="">Escolha o operador</option>' + (USUARIOS_COLETOR_CACHE || [])
    .filter(u => u.ativo !== false)
    .map(u => `<option value="${esc(u.login)}">${esc(u.nome_operador || u.login)}</option>`).join("");
  dest.value = atual;
}
// pagina: número da página; sem número = nova busca com os filtros da tela
async function loadBaseQualificada(pagina) {
  const novaBusca = typeof pagina !== "number";
  if (novaBusca) { BQ_FILTROS = bqFiltrosTela(); BQ_PAGINA = 0; } else { BQ_PAGINA = pagina; }
  const tbody = $("listaBaseQuali");
  tbody.innerHTML = '<tr><td colspan="7"><small>Buscando...</small></td></tr>';
  $("btnBaseQualiCsv").disabled = true;
  try {
    const r = await rpc("rpc_admin_base_qualificada", { p_admin_password: ADMIN_PASS, p_filtros: {
      ...BQ_FILTROS, limite: BQ_POR_PAGINA, offset: BQ_PAGINA * BQ_POR_PAGINA } });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    // cidades disponíveis (mantém a escolhida)
    const sel = $("bqCidade"), atual = sel.value;
    sel.innerHTML = '<option value="">Todas</option>' + (r.cidades || []).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    sel.value = atual;
    BQ_LINHAS = r.linhas || [];
    BQ_TOTAL = r.total || 0;
    const pz = r.por_zona || {}, pt = r.por_tipo || {};
    const pilula = (t) => `<span style="display:inline-block;background:#f1ecf4;color:#6C0070;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:700;margin:0 4px 4px 0">${t}</span>`;
    $("bqResumo").innerHTML = pilula(`${r.total} profissionais`) +
      Object.keys(BQ_ZONA).filter(z => pz[z]).map(z => pilula(`${BQ_ZONA[z]}: ${pz[z]}`)).join("") +
      Object.keys(pt).map(t => pilula(`${BQ_TIPO[t] || "Sem tipo"}: ${pt[t]}`)).join("");
    bqRenderPaginas();
    bqPreencherDestinos();
    $("bqFila").style.display = BQ_TOTAL ? "flex" : "none";
    if (!BQ_LINHAS.length) {
      tbody.innerHTML = '<tr><td colspan="7"><small>Ninguém com esses filtros ainda. As marcações aparecem aqui conforme os operadores clicam na zona/tipo na bolha (extensão 3.15.0 ou mais nova).</small></td></tr>';
    } else {
      tbody.innerHTML = BQ_LINHAS.map(l => `
        <tr>
          <td>${esc(l.nome || "—")}${l.empresas_marcaram > 1 ? ` <small title="Empresas que marcaram esta pessoa">(${l.empresas_marcaram} empresas)</small>` : ""}</td>
          <td>${esc(l.telefone || "")}</td>
          <td>${esc(l.cidade || "—")}</td>
          <td>${(l.zonas || []).map(z => BQ_ZONA[z] || z).join(", ") || "—"}</td>
          <td>${esc(BQ_TIPO[l.tipo] || "—")}</td>
          <td>${bqData(l.ultima_abordagem)}</td>
          <td>${esc(l.marcado_por || "")}${l.empresa ? `<br><small>${esc(l.empresa)}</small>` : ""}<br><small>${bqData(l.atualizado_em)}</small></td>
        </tr>`).join("");
      $("btnBaseQualiCsv").disabled = false;
    }
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7"><small>${/rpc_admin_base_qualificada|function|404/i.test(e.message) ? "Falta rodar o SQL QUALI_1 / QUALI_2 no Supabase do Coletor." : esc(e.message)}</small></td></tr>`;
  }
  if (novaBusca) loadQualiOperadores();
}
async function loadQualiOperadores() {
  const tbody = $("listaQualiOperadores");
  try {
    const r = await rpc("rpc_admin_qualificacao_operadores", { p_admin_password: ADMIN_PASS, p_dias: 30 });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    const ops = (r.operadores || []).filter(o => o.abordados > 0);
    // com_tipo vem do SQL QUALI_3; sem ele, a coluna fica com "—".
    const cor = p => p >= 50 ? "#1a7a3d" : p >= 20 ? "#b45309" : "#b91c1c";
    tbody.innerHTML = ops.length ? ops.map(o => `
      <tr><td>${esc(o.nome || o.login)}</td><td>${o.abordados}</td>
        <td>${o.com_tipo != null ? o.com_tipo : "—"}</td><td>${o.qualificados}</td>
        <td><b style="color:${cor(o.pct)}">${o.pct}%</b></td></tr>`).join("")
      : '<tr><td colspan="5"><small>Nenhuma abordagem nos últimos 30 dias.</small></td></tr>';
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="4"><small>${esc(e.message)}</small></td></tr>`;
  }
}
// Exporta TUDO o que bate com o filtro (não só a página), buscando em lotes de 1000.
async function exportarBaseQualificada() {
  const btn = $("btnBaseQualiCsv");
  const rotulo = btn.textContent;
  btn.disabled = true;
  const todas = [];
  try {
    for (let off = 0; off < BQ_TOTAL; off += 1000) {
      btn.textContent = `Exportando ${Math.min(off + 1000, BQ_TOTAL)} de ${BQ_TOTAL}...`;
      const r = await rpc("rpc_admin_base_qualificada", { p_admin_password: ADMIN_PASS, p_filtros: { ...BQ_FILTROS, limite: 1000, offset: off } });
      if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
      todas.push(...(r.linhas || []));
      if (!(r.linhas || []).length) break;
    }
  } catch (e) {
    alert("Não consegui exportar tudo: " + e.message);
    btn.textContent = rotulo; btn.disabled = false;
    return;
  }
  btn.textContent = rotulo; btn.disabled = false;
  const q = (v) => { const s = String(v == null ? "" : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const linhas = [["Nome", "Telefone", "Cidade", "Zonas", "Tipo", "Última abordagem", "Marcado por", "Marcado em"]]
    .concat(todas.map(l => [l.nome, l.telefone, l.cidade, (l.zonas || []).map(z => BQ_ZONA[z] || z).join(" / "),
      BQ_TIPO[l.tipo] || "", bqData(l.ultima_abordagem).replace("—", ""), l.marcado_por, bqData(l.atualizado_em)]));
  const csv = "﻿" + linhas.map(l => l.map(q).join(";")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `base-qualificada-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function enviarBaseQualiParaFila() {
  const login = $("bqDestino").value;
  const qtd = Math.min(Math.max(parseInt($("bqQtd").value, 10) || 0, 1), 500);
  if (!login) { alert("Escolha o operador."); return; }
  if (!confirm(`Colocar até ${qtd} contato(s) deste recorte na fila de ${login}?`)) return;
  const btn = $("btnBaseQualiFila");
  btn.disabled = true;
  try {
    const r = await rpc("rpc_admin_quali_para_fila", { p_admin_password: ADMIN_PASS, p_login: login, p_filtros: BQ_FILTROS || bqFiltrosTela(), p_quantidade: qtd });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    alert(`✅ ${r.na_fila} contato(s) entraram na fila de ${login}.` +
      (r.bloqueados_outra_empresa ? `\n${r.bloqueados_outra_empresa} ficaram de fora: outra empresa falou com eles nos últimos 30 dias.` : "") +
      (r.na_fila === 0 && !r.bloqueados_outra_empresa ? "\nNinguém disponível: todos já foram abordados pela empresa nos últimos 30 dias ou já estão na fila." : ""));
  } catch (e) {
    alert(/rpc_admin_quali_para_fila|function|404/i.test(e.message) ? "Falta rodar o SQL QUALI_2 no Supabase do Coletor." : "⚠️ " + e.message);
  }
  btn.disabled = false;
}
$("btnBaseQuali")?.addEventListener("click", () => loadBaseQualificada());
$("btnBaseQualiFila")?.addEventListener("click", enviarBaseQualiParaFila);
$("btnBaseQualiCsv")?.addEventListener("click", exportarBaseQualificada);
$("bqBusca")?.addEventListener("keydown", (e) => { if (e.key === "Enter") loadBaseQualificada(); });
// ===== Sites de corretores (SQL SITES_1) =====
const SITE_BASE = "https://www.rhimob.com.br";
let SITES_CACHE = [];
function siteUrls(s) {
  const site = `${SITE_BASE}/corretor/${s.cidade_slug}/${s.nome_slug}`;
  return { site, previa: `${site}?t=${s.token_edicao}`, painel: `${SITE_BASE}/meu-site?t=${s.token_edicao}` };
}
async function loadSites() {
  const tbody = $("listaSites");
  if (!tbody) return;
  try {
    const r = await rpc("rpc_admin_sites", { p_admin_password: ADMIN_PASS });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    SITES_CACHE = r.sites || [];
    const ext = document.documentElement.dataset.rhimobExt;
    if ($("stExtStatus")) $("stExtStatus").innerHTML = ext
      ? '<span style="color:#1a7a3d">🟢 Extensão RH IMOB ' + esc(ext) + ' ligada: o botão 💬 WhatsApp escreve no WhatsApp que já está aberto.</span>'
      : '<span style="color:#b45309">⚪ Extensão RH IMOB não encontrada nesta página: instale a 3.30.0 (ou mais nova) e recarregue (F5) para o botão 💬 WhatsApp escrever no WhatsApp aberto.</span>';
    $("stOperadores").innerHTML = (r.operadores || []).map(o =>
      `<label style="display:flex;gap:5px;align-items:center;margin:0;font-weight:600"><input type="checkbox" data-site-op="${esc(o.login)}" ${o.pode ? "checked" : ""} style="width:auto;margin:0"> ${esc(o.nome || o.login)}</label>`).join("")
      || "<small>Nenhum operador ativo.</small>";
    $("stOperadores").querySelectorAll("[data-site-op]").forEach(cb => cb.addEventListener("change", async () => {
      cb.disabled = true;
      try {
        const x = await rpc("rpc_admin_definir_pode_criar_site", { p_admin_password: ADMIN_PASS, p_login: cb.dataset.siteOp, p_pode: cb.checked });
        if (!x || !x.ok) throw new Error((x && x.error) || "não salvou");
      } catch (e) { cb.checked = !cb.checked; alert("❌ " + e.message); }
      cb.disabled = false;
    }));
    const rot = { RASCUNHO: '<span style="color:#b45309;font-weight:700">Rascunho</span>', PUBLICADO: '<span style="color:#1a7a3d;font-weight:700">No ar</span>', DESATIVADO: '<span style="color:#999;font-weight:700">Desativado</span>' };
    tbody.innerHTML = SITES_CACHE.length ? SITES_CACHE.map(s => {
      const u = siteUrls(s);
      return `<tr><td><b>${esc(s.nome)}</b><br><small>${esc(s.telefone)}</small></td><td>${esc(s.cidade)}</td><td>${rot[s.status] || esc(s.status)}</td><td>${s.fotos}</td>
        <td>${limitesSiteHtml(s)}</td>
        <td><small>${esc(s.criado_por || "—")}<br>${s.criado_em ? new Date(s.criado_em).toLocaleDateString("pt-BR") : ""}</small></td>
        <td style="white-space:nowrap">
          <button type="button" class="ghost" data-site-wa="${s.id}" style="font-size:12px;color:#128c4a" title="Escreve a mensagem no WhatsApp que já está aberto. Confira e aperte Enter.">💬 WhatsApp</button>
          <a href="${esc(s.status === "PUBLICADO" ? u.site : u.previa)}" target="_blank" rel="noopener" class="ghost" style="font-size:12px">👀 Ver</a>
          <a href="${esc(u.painel)}" target="_blank" rel="noopener" class="ghost" style="font-size:12px" title="Abre o painel do corretor numa aba nova">🔗 Link do painel</a><button type="button" class="ghost" data-site-copiar="${s.id}" style="font-size:12px;padding-left:6px;padding-right:6px" title="Copiar o link do painel">📋</button>
          ${s.status === "DESATIVADO"
            ? `<button type="button" class="ghost" data-site-status="${s.id}" data-novo="RASCUNHO" style="font-size:12px">Reativar</button>`
            : `<button type="button" class="ghost" data-site-status="${s.id}" data-novo="DESATIVADO" style="font-size:12px;color:#b91c1c">Desativar</button>`}
        </td></tr>`;
    }).join("") : '<tr><td colspan="7"><small>Nenhum site criado ainda.</small></td></tr>';
    tbody.querySelectorAll("[data-site-copiar]").forEach(b => b.addEventListener("click", () => {
      const s = SITES_CACHE.find(x => String(x.id) === b.dataset.siteCopiar);
      if (s) navigator.clipboard.writeText(siteUrls(s).painel).then(() => { b.textContent = "✅"; setTimeout(() => { b.textContent = "📋"; }, 1500); });
    }));
    tbody.querySelectorAll("[data-site-wa]").forEach(b => b.addEventListener("click", async () => {
      const s = SITES_CACHE.find(x => String(x.id) === b.dataset.siteWa); if (!s) return;
      b.disabled = true;
      const r = await abrirWhatsAppExt(s.telefone, msgSiteWa(s));
      b.disabled = false;
      b.textContent = r.ok ? "✅ No WhatsApp" : "💬 WhatsApp";
      if (r.ok) setTimeout(() => { b.textContent = "💬 WhatsApp"; }, 2500);
      else if (r.aviso) alert(r.aviso);
    }));
    tbody.querySelectorAll("[data-site-lim]").forEach(b => b.addEventListener("click", async () => {
      const s = SITES_CACHE.find(x => String(x.id) === b.dataset.siteLim); if (!s) return;
      const leads = pedirLimite(`Limite de LEADS por mês para ${s.nome}`, s.limite_leads); if (leads === undefined) return;
      let ind = s.limite_indicacoes;
      if (s.profissao === "IMOBILIARIA" || s.profissao === "GERENTE") { ind = pedirLimite(`Limite de INDICAÇÕES para a vaga por mês (${s.nome})`, s.limite_indicacoes); if (ind === undefined) return; }
      const x = await rpc("rpc_admin_site_limites", { p_admin_password: ADMIN_PASS, p_id: s.id, p_leads: leads == null ? -1 : leads, p_indicacoes: ind == null ? -1 : ind }).catch(e => ({ ok: false, error: e.message }));
      if (!x || !x.ok) { alert(/rpc_admin_site_limites|function|404/i.test((x && x.error) || "") ? "Falta rodar o SQL REDE_6 no Supabase do Coletor." : "❌ " + ((x && x.error) || "não salvou")); return; }
      loadSites();
    }));
    tbody.querySelectorAll("[data-site-status]").forEach(b => b.addEventListener("click", async () => {
      if (b.dataset.novo === "DESATIVADO" && !confirm("Desativar este site? Ele sai do ar e o painel do corretor deixa de abrir.")) return;
      b.disabled = true;
      try {
        const x = await rpc("rpc_admin_site_status", { p_admin_password: ADMIN_PASS, p_id: Number(b.dataset.siteStatus), p_status: b.dataset.novo });
        if (!x || !x.ok) throw new Error((x && x.error) || "não salvou");
        loadSites();
      } catch (e) { alert("❌ " + e.message); b.disabled = false; }
    }));
  } catch (e) {
    const falta = /rpc_admin_sites|function|404/i.test(e.message);
    tbody.innerHTML = `<tr><td colspan="7"><small>${falta ? "Falta rodar o SQL SITES_1 no Supabase do Coletor." : esc(e.message)}</small></td></tr>`;
    if ($("stOperadores")) $("stOperadores").innerHTML = "";
  }
}
// Mensagem do botão 💬 da lista de sites: quem ainda não publicou recebe o
// link do painel; quem já está no ar recebe o site e o painel.
function msgSiteWa(s) {
  const u = siteUrls(s);
  const nome = String(s.nome || "").trim().split(/\s+/)[0] || "";
  const guia = SITE_BASE + "/como-usar-o-painel";
  if (s.status === "PUBLICADO") {
    return `Oi, ${nome}! Tudo bem? Aqui é da RH IMOB.

Seu site de corretor parceiro está no ar: ${u.site}

Para colocar mais imóveis e fotos, use o seu painel:
${u.painel}

Qualquer dúvida, é só me chamar aqui.`;
  }
  return `Oi, ${nome}! Tudo bem? Aqui é da RH IMOB.

Seu site de corretor parceiro já está criado. Falta só colocar suas fotos e publicar, e dá para fazer pelo celular mesmo:
${u.painel}

Passo a passo com imagens: ${guia}

Qualquer dúvida, é só me chamar aqui.`;
}
// Escreve a mensagem no WhatsApp Web que já está aberto, pela extensão RH IMOB
// Aceleradora (rh_site.js, versão 3.30.0 ou mais nova). Quem envia é você,
// conferindo e apertando Enter. Sem a extensão neste navegador, abre o
// WhatsApp numa aba nova.
let WA_EXT_SEQ = 0;
function abrirWhatsAppExt(telefone, texto) {
  const dig = String(telefone || "").replace(/\D/g, "");
  const fone = dig.length >= 12 ? dig : "55" + dig;
  if (!document.documentElement.dataset.rhimobExt) {
    const abrir = confirm("A extensão RH IMOB não está ligada nesta página, então não dá para escrever no WhatsApp que já está aberto.\n\n" +
      "Para funcionar: instale a extensão 3.30.0 (ou mais nova) e recarregue esta página (F5).\n\n" +
      "Quer abrir o WhatsApp numa aba nova mesmo assim?");
    if (abrir) window.open("https://api.whatsapp.com/send?phone=" + fone + "&text=" + encodeURIComponent(texto), "_blank", "noopener");
    return Promise.resolve({ ok: abrir });
  }
  const id = "wa" + (++WA_EXT_SEQ);
  return new Promise(resolve => {
    const fim = (r) => { window.removeEventListener("message", ouvir); clearTimeout(tempo); resolve(r); };
    const ouvir = (e) => {
      if (e.source !== window || !e.data || e.data.fonte !== "rhimob-ext" || e.data.id !== id) return;
      if (e.data.ok) return fim({ ok: true });
      const avisos = {
        sem_whatsapp: "Abra o WhatsApp Web neste navegador (com a extensão RH IMOB ligada) e clique de novo.",
        whatsapp_sem_extensao: "A aba do WhatsApp não respondeu. Recarregue o WhatsApp Web (F5), espere carregar e clique de novo.",
        extensao_recarregada: "A extensão foi atualizada. Recarregue esta página (F5) e clique de novo."
      };
      fim({ ok: false, aviso: avisos[e.data.error] || "Não consegui abrir a conversa no WhatsApp. Tente de novo." });
    };
    const tempo = setTimeout(() => fim({ ok: false, aviso: "A extensão não respondeu. Recarregue esta página (F5) e tente de novo." }), 8000);
    window.addEventListener("message", ouvir);
    window.postMessage({ fonte: "rhimob-admin", tipo: "ABRIR_WA", id, telefone: fone, texto }, location.origin);
  });
}

async function criarSiteAdmin() {
  const nome = $("stNome").value.trim(), tel = $("stTel").value.trim(), cidade = $("stCidade").value.trim();
  if (!nome || !tel || !cidade) { alert("Preencha nome, WhatsApp e cidade."); return; }
  const btn = $("btnStCriar");
  btn.disabled = true;
  try {
    const r = await rpc("rpc_admin_site_criar", { p_admin_password: ADMIN_PASS, p_telefone: tel, p_nome: nome, p_cidade: cidade });
    if (!r || !r.ok) throw new Error((r && r.error) || "não criou");
    const u = siteUrls(r);
    $("stResultado").innerHTML = `${r.ja_existia ? "ℹ️ Este WhatsApp já tinha site." : "✅ Site criado (rascunho)."} Painel do corretor: <a href="${esc(u.painel)}" target="_blank" rel="noopener">${esc(u.painel)}</a> · <a href="${esc(u.previa)}" target="_blank" rel="noopener">Prévia</a>`;
    $("stNome").value = ""; $("stTel").value = ""; $("stCidade").value = "";
    loadSites();
  } catch (e) {
    alert(/rpc_admin_site_criar|function|404/i.test(e.message) ? "Falta rodar o SQL SITES_1 no Supabase do Coletor." : "❌ " + e.message);
  }
  btn.disabled = false;
}
$("btnStCriar")?.addEventListener("click", criarSiteAdmin);
// CRECI dos corretores liberados antes do SQL SITES_2 (busca no banco CRECI, sem gastar cota).
async function buscarCreciAntigos() {
  const btn = $("btnStCreci"), out = $("stCreciRes");
  btn.disabled = true;
  let gravados = 0, ignorar = [], erro = null;
  try {
    for (let volta = 0; volta < 100; volta++) {
      out.textContent = `Buscando… ${gravados} CRECI guardado(s)`;
      const r = await fetch("/api/admin-creci", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senha: ADMIN_PASS, acao: "creci_antigos", ignorar }) }).then(x => x.json());
      if (!r || !r.ok) throw new Error((r && r.error) || "falhou");
      gravados += r.gravados || 0;
      ignorar = ignorar.concat(r.nao_achados || []);
      if (r.acabou || (!r.gravados && !(r.nao_achados || []).length)) break;
    }
  } catch (e) { erro = /rpc_admin_creci_pendentes|SITES_2/i.test(e.message) ? "Falta rodar o SQL SITES_2 no Supabase do Coletor." : e.message; }
  out.innerHTML = `✅ ${gravados} CRECI guardado(s)` + (ignorar.length ? ` · ${ignorar.length} contato(s) sem CRECI no banco` : "") + (erro ? `<br>⚠️ ${esc(erro)}` : "");
  btn.disabled = false;
}
$("btnStCreci")?.addEventListener("click", buscarCreciAntigos);

// ===== Contratando agora (SQL CONTRAT_1) =====
async function loadContratando() {
  const tbody = $("listaContratando");
  if (!tbody) return;
  try {
    const r = await rpc("rpc_admin_contratando", { p_admin_password: ADMIN_PASS, p_cidade: $("ctCidade").value || null });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    const sel = $("ctCidade"), atual = sel.value;
    sel.innerHTML = '<option value="">Todas</option>' + (r.cidades || []).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    sel.value = atual;
    const linhas = r.linhas || [];
    const vagas = linhas.reduce((s, l) => s + (Number(l.vagas) || 0), 0);
    $("ctResumo").innerHTML = linhas.length
      ? `<span style="display:inline-block;background:#fdf2e3;color:#8a4b00;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;margin-right:6px">${linhas.length} empresa(s) contratando</span>` + (vagas ? `<span style="display:inline-block;background:#fdf2e3;color:#8a4b00;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700">${vagas} vaga(s) informada(s)</span>` : "") : "";
    tbody.innerHTML = linhas.length ? linhas.map(l => {
      const tel = String(l.telefone || "").replace(/\D/g, "");
      const wa = tel ? `https://wa.me/${tel.startsWith("55") ? tel : "55" + tel}` : "";
      return `<tr><td><b>${esc(l.nome || "—")}</b><br><small>${esc(BQ_TIPO[l.tipo] || l.tipo || "")}</small></td><td>${esc(l.cidade || "—")}</td>
        <td>${l.vagas ? `<b>${l.vagas}</b>` : '<small style="color:#999">não informou</small>'}</td>
        <td><small>${esc(l.marcado_por || "—")}</small></td><td><small>${l.desde ? new Date(l.desde).toLocaleDateString("pt-BR") : ""}</small></td>
        <td>${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener" style="font-size:12px">💬 WhatsApp</a>` : ""}</td></tr>`;
    }).join("") : '<tr><td colspan="6"><small>Ninguém marcado como contratando ainda.</small></td></tr>';
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6"><small>${/rpc_admin_contratando|function|404/i.test(e.message) ? "Falta rodar o SQL CONTRAT_1 no Supabase do Coletor." : esc(e.message)}</small></td></tr>`;
  }
}
$("btnContratando")?.addEventListener("click", loadContratando);
$("ctCidade")?.addEventListener("change", loadContratando);

// ===== Começar operação nova (SQL OPNOVA_1) =====
// Antes de um lote novo: os contatos que ficaram em "Novo" (nunca receberam
// mensagem) vão para "Encerrado", a fila da máquina do operador é zerada e,
// se escolhido, começa uma nova contagem do funil. Quem já recebeu mensagem
// ou está em conversa não é tocado.
async function comecarOperacaoNova(login, nome, opts) {
  opts = opts || {};
  if (!opts.semPerguntar && !confirm(`Começar uma operação nova para ${nome}?\n\n• Os contatos dele que ficaram em "Novo" (nunca receberam mensagem) vão para "Encerrado". Nada é apagado.\n• A fila da extensão dele é zerada (em até 3 min).\n• Quem já recebeu mensagem ou está em conversa continua como está e não recebe de novo.\n\nDepois disso, coloque o lote novo na fila.`)) return false;
  const novaContagem = opts.novaContagem != null ? opts.novaContagem
    : confirm(`Começar também uma NOVA CONTAGEM do funil de ${nome}? (recomendado)\n\nOK = sim: os números recomeçam do zero e a contagem atual fica guardada no histórico.\nCancelar = não: mantém a contagem atual.`);
  try {
    const r = await rpc("rpc_admin_encerrar_novos", { p_admin_password: ADMIN_PASS, p_login: login });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    await rpc("rpc_admin_definir_comando", { p_admin_password: ADMIN_PASS, p_login: login, p_comando: { tipo: "ZERAR_FILA" } });
    let contagem = false, avisoContagem = "";
    if (novaContagem) {
      const c = await rpc("rpc_admin_reiniciar_funil", { p_admin_password: ADMIN_PASS, p_login: login, p_nota: "Operação nova" }).catch(e => ({ ok: false, error: e.message }));
      contagem = !!(c && c.ok);
      if (!contagem) avisoContagem = "\n• ⚠️ A nova contagem do funil não foi feita: " + ((c && c.error) || "sem resposta");
    }
    if (!opts.semAviso) alert(`✅ Operação nova para ${nome}.\n\n• ${r.encerrados} contato(s) que estavam em "Novo" foram para "Encerrado".\n• A fila da extensão dele é zerada em até 3 minutos.` +
      (contagem ? "\n• Nova contagem do funil iniciada." : "") + avisoContagem + "\n\nAgora é só colocar o lote novo na fila.");
    return { ok: true, encerrados: r.encerrados, contagem };
  } catch (e) {
    alert(/rpc_admin_encerrar_novos|function|404/i.test(e.message) ? "Falta rodar o SQL OPNOVA_1 no Supabase do Coletor." : "❌ " + e.message);
    return false;
  }
}

// ===== Corretores CRECI → fila do operador (/api/admin-creci + SQL CRECI_ADM_1) =====
// O servidor usa o acesso do próprio operador ao banco CRECI: a busca esconde
// quem a empresa dele já liberou e o consumo cai no limite da empresa dele.
async function adminCreci(body) {
  const r = await fetch("/api/admin-creci", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ senha: ADMIN_PASS, ...body })
  });
  const d = await r.json().catch(() => null);
  if (!d) throw new Error("Resposta inválida do servidor (HTTP " + r.status + ")");
  if (!d.ok) throw new Error(d.error || "Falhou");
  return d;
}
function crPreencherOperadores() {
  const sel = $("crOperador");
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '<option value="">Escolha o operador</option>' + (USUARIOS_COLETOR_CACHE || [])
    .filter(u => u.ativo !== false)
    .map(u => `<option value="${esc(u.login)}">${esc(u.nome_operador || u.login)}</option>`).join("");
  sel.value = atual;
}
function crFiltros() {
  return { cidade: $("crCidade").value || null, ano: $("crAno").value || null, cargo: $("crCargo").value || null };
}
function crOpcoesHtml(lista, campo, rotuloTodos) {
  const total = (lista || []).reduce((s, x) => s + (Number(x.total) || 0), 0);
  return `<option value="">${rotuloTodos}${total ? " (" + total + ")" : ""}</option>` + (lista || [])
    .map(x => `<option value="${esc(x[campo])}">${esc(x[campo])}${x.total != null ? " (" + x.total + ")" : ""}</option>`).join("");
}
async function crCarregar() {
  const login = $("crOperador").value;
  if (!login) { alert("Escolha o operador."); return; }
  const btn = $("btnCrCarregar");
  btn.disabled = true; btn.textContent = "Carregando…";
  $("crResumo").innerHTML = ""; $("crAndamento").innerHTML = "";
  try {
    const d = await adminCreci({ acao: "contexto", login });
    $("crCidade").innerHTML = crOpcoesHtml(d.cidades, "cidade", "Todas");
    $("crFiltros").style.display = "";
    await crAtualizarOpcoes();
  } catch (e) {
    $("crFiltros").style.display = "none";
    alert("⚠️ " + e.message);
  }
  btn.disabled = false; btn.textContent = "Carregar filtros";
}
async function crAtualizarOpcoes() {
  const login = $("crOperador").value;
  if (!login) return;
  const f = crFiltros();
  try {
    const d = await adminCreci({ acao: "opcoes", login, cidade: f.cidade, ano: f.ano, cargo: f.cargo });
    const ano = $("crAno").value, cargo = $("crCargo").value;
    $("crAno").innerHTML = crOpcoesHtml(d.anos, "ano", "Todos");
    $("crCargo").innerHTML = crOpcoesHtml(d.cargos, "cargo", "Todos");
    $("crAno").value = ano; $("crCargo").value = cargo;
  } catch (_) { /* sem contagem: os filtros continuam valendo */ }
  if (!$("crCampanha").dataset.editado) {
    $("crCampanha").value = "Corretores CRECI" + (f.cidade ? " — " + f.cidade : "") + (f.ano ? " — " + f.ano : "");
  }
}
async function crContar() {
  const login = $("crOperador").value;
  if (!login) return;
  $("crResumo").textContent = "Contando…";
  try {
    const d = await adminCreci({ acao: "contar", login, filtros: crFiltros() });
    $("crResumo").innerHTML = `<b>${d.total}</b> corretor(es) disponíveis neste filtro para a empresa deste operador.`;
  } catch (e) { $("crResumo").textContent = "⚠️ " + e.message; }
}
async function crEnviar() {
  const login = $("crOperador").value;
  const nome = $("crOperador").selectedOptions[0]?.textContent || login;
  const qtd = Math.min(Math.max(parseInt($("crQtd").value, 10) || 0, 1), 500);
  if (!login) { alert("Escolha o operador."); return; }
  const campanha = $("crCampanha").value.trim() || "Corretores CRECI";
  const opNova = $("crOpNova").checked;
  if (!confirm(`Liberar até ${qtd} corretor(es) e colocar na fila de ${nome}?\n\nCampanha: "${campanha}"\n\nCada corretor é descontado do limite da empresa dele.` +
    (opNova ? `\n\nAntes, começa uma operação nova: os contatos dele que ficaram em "Novo" vão para "Encerrado", a fila dele é zerada e o funil recomeça a contagem.` : ""))) return;
  const btn = $("btnCrEnviar");
  btn.disabled = true;
  let opNovaTxt = "";
  if (opNova) {
    $("crAndamento").textContent = "Começando a operação nova…";
    const o = await comecarOperacaoNova(login, nome, { semPerguntar: true, novaContagem: true, semAviso: true });
    if (!o) { btn.disabled = false; $("crAndamento").textContent = ""; return; }
    opNovaTxt = `🔄 Operação nova: ${o.encerrados} contato(s) antigos em "Novo" foram para "Encerrado"${o.contagem ? " e o funil recomeçou a contagem" : ""}.<br>`;
    $("crOpNova").checked = false;
  }
  const tot = { liberados: 0, na_fila: 0, ja_estavam: 0, falhas: 0 };
  let aviso = null, erro = null;
  try {
    while (tot.liberados < qtd) {
      $("crAndamento").textContent = `Liberando… ${tot.liberados} de ${qtd}`;
      const d = await adminCreci({ acao: "enviar", login, filtros: crFiltros(), campanha, lote: Math.min(25, qtd - tot.liberados) });
      ["liberados", "na_fila", "ja_estavam", "falhas"].forEach(k => { tot[k] += Number(d[k]) || 0; });
      if (d.aviso) aviso = d.aviso;
      // Acabou o filtro, o limite, ou nada saiu neste lote: para (não fica tentando os mesmos).
      if (d.acabou || !d.liberados) break;
    }
  } catch (e) { erro = e.message; }
  btn.disabled = false;
  $("crAndamento").innerHTML = opNovaTxt +
    `✅ <b>${tot.na_fila}</b> corretor(es) entraram na fila de ${esc(nome)}` +
    (tot.ja_estavam ? ` · ${tot.ja_estavam} já estavam na fila` : "") +
    (tot.falhas ? ` · ${tot.falhas} falharam` : "") +
    (tot.liberados < qtd && !erro ? ` · o filtro tinha menos corretores disponíveis que o pedido` : "") +
    (aviso ? `<br>⚠️ ${esc(aviso)}` : "") +
    (erro ? `<br>⚠️ Parou por erro: ${esc(erro)}` : "") +
    (tot.na_fila ? `<br><small>A extensão de ${esc(nome)} começa o disparo em até 3 minutos (precisa estar aberta e logada).</small>` : "");
  crContar();
}
$("crOperador")?.addEventListener("focus", crPreencherOperadores);
$("crOperador")?.addEventListener("change", () => { $("crFiltros").style.display = "none"; $("crCampanha").dataset.editado = ""; });
$("btnCrCarregar")?.addEventListener("click", crCarregar);
["crCidade", "crAno", "crCargo"].forEach(id => $(id)?.addEventListener("change", () => { $("crResumo").innerHTML = ""; crAtualizarOpcoes(); }));
$("crCampanha")?.addEventListener("input", () => { $("crCampanha").dataset.editado = "1"; });
$("btnCrContar")?.addEventListener("click", crContar);
$("btnCrEnviar")?.addEventListener("click", crEnviar);

// ===== Fontes de leads — Planilha do Google (SQL FONTES_1_planilha) =====
// A extensão não entra aqui: o robô (Apps Script) lê a planilha a cada 10 min
// via /api/planilha-sync e usa estas RPCs (rpc_admin_fonte_*) com a senha de admin.
function fpOperadoresHtml(sel) {
  const atual = sel ? sel.value : "";
  return '<option value="">Escolha o operador</option>' + (USUARIOS_COLETOR_CACHE || [])
    .filter(u => u.ativo !== false)
    .map(u => `<option value="${esc(u.login)}"${u.login === atual ? " selected" : ""}>${esc(u.nome_operador || u.login)}</option>`).join("");
}
function fpPreencherOperadores() {
  const sel = $("fpOperador");
  if (sel) sel.innerHTML = fpOperadoresHtml(sel);
  const ps = $("fpPoolSel");
  if (ps) ps.innerHTML = fpOperadoresHtml(ps);
}
// ===== Fila compartilhada (pool de operadores) =====
let _fpPool = []; // logins no rodízio
function fpNomeOp(login) {
  const u = (USUARIOS_COLETOR_CACHE || []).find(x => x.login === login);
  return (u && (u.nome_operador || u.login)) || login;
}
// Empresa JÁ cadastrada do operador (pra {empresa} na mensagem): usa o empresa_msg
// dele; senão deriva do nome da conta vinculada. O admin não precisa digitar.
function fpEmpresaDoOperador(login) {
  const u = (USUARIOS_COLETOR_CACHE || []).find(x => x.login === login);
  if (!u) return "";
  if (u.empresa_msg && u.empresa_msg.trim()) return u.empresa_msg.trim();
  const n = typeof nomeDaConta === "function" ? nomeDaConta(u.conta_id_plataforma) : "";
  return (n && n !== "—" && n !== u.conta_id_plataforma) ? n : "";
}
function fpAutoEmpresa() {
  if (!$("fpEmpresa")) return;
  const emp = fpEmpresaDoOperador($("fpOperador") && $("fpOperador").value);
  $("fpEmpresa").value = emp; // vem do cadastro do operador (automático)
}
function fpPoolRender() {
  const box = $("fpPoolChips"); if (!box) return;
  box.innerHTML = _fpPool.map(lg =>
    `<span style="display:inline-flex;align-items:center;gap:6px;background:#efe4f7;border:1px solid #d8c7df;border-radius:14px;padding:3px 10px;font-size:12px">`
    + esc(fpNomeOp(lg))
    + `<button type="button" data-pool-rm="${esc(lg)}" title="Tirar da fila" style="background:none;border:none;color:#b00;cursor:pointer;font-size:13px;line-height:1">✕</button></span>`
  ).join("") || '<small style="color:#aaa">Nenhum operador na fila ainda.</small>';
  box.querySelectorAll("[data-pool-rm]").forEach(b =>
    b.addEventListener("click", () => { _fpPool = _fpPool.filter(x => x !== b.dataset.poolRm); fpPoolRender(); }));
}
function fpPoolAdd() {
  const lg = $("fpPoolSel") && $("fpPoolSel").value;
  if (!lg) return;
  if (!_fpPool.includes(lg)) _fpPool.push(lg);
  if ($("fpPoolSel")) $("fpPoolSel").value = "";
  fpPoolRender();
}
function fpModoToggle() {
  const pool = $("fpModo") && $("fpModo").value === "pool";
  if ($("fpPoolWrap")) $("fpPoolWrap").style.display = pool ? "" : "none";
  if ($("fpDestinoWrap")) $("fpDestinoWrap").style.display = pool ? "none" : "";
}
// Aceita o link inteiro OU só o ID; devolve só o ID da planilha.
function fpExtrairSheetId(txt) {
  const s = String(txt || "").trim();
  const m = s.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (m) return m[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(s)) return s; // já colou só o ID
  return "";
}
function fpLimparForm() {
  $("fpId").value = "";
  ["fpNome","fpLink","fpAba","fpColNome","fpColTel","fpColCidade","fpColProf","fpColInt","fpLinkVaga","fpEmpresa"].forEach(id => { if ($(id)) $(id).value = ""; });
  $("fpTipo").value = "talentos";
  $("fpOperador").value = "";
  $("fpAtivo").checked = true;
  if ($("fpModo")) $("fpModo").value = "destino";
  _fpPool = []; fpPoolRender(); fpModoToggle();
  $("fpMsg").textContent = "";
  $("btnFpSalvar").textContent = "💾 Salvar fonte";
}
async function fpCarregarLista() {
  const box = $("fpLista");
  if (!box) return;
  fpPreencherOperadores();
  try {
    const r = await rpc("rpc_admin_fontes_listar", { p_admin_password: ADMIN_PASS });
    if (!r || !r.ok) throw new Error((r && r.error) || "Falhou");
    const fontes = r.fontes || [];
    if (!fontes.length) { box.innerHTML = '<small style="color:#888">Nenhuma planilha cadastrada ainda. Preencha o formulário acima e salve.</small>'; return; }
    const nomeOp = (login) => {
      const u = (USUARIOS_COLETOR_CACHE || []).find(x => x.login === login);
      return u ? (u.nome_operador || u.login) : login;
    };
    const dt = (iso) => { if (!iso) return "nunca"; const d = new Date(iso); return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
    box.innerHTML = `<table style="width:100%;border-collapse:collapse">
      <thead><tr style="text-align:left;color:#666;border-bottom:1px solid #eee">
        <th style="padding:4px">Fonte</th><th style="padding:4px">Destino</th><th style="padding:4px">Tipo</th>
        <th style="padding:4px">Última leitura</th><th style="padding:4px">Importados</th><th style="padding:4px"></th><th style="padding:4px"></th>
      </tr></thead><tbody>` + fontes.map(f => `
        <tr style="border-bottom:1px solid #f3f3f3${f.ativo ? "" : ";opacity:.55"}">
          <td style="padding:4px"><b>${esc(f.nome || "(sem nome)")}</b>${f.ativo ? "" : ' <span style="color:#b00">(pausada)</span>'}</td>
          <td style="padding:4px">${f.modo === "pool"
            ? ("🔀 Fila: " + (Array.isArray(f.pool_logins) ? f.pool_logins.map(nomeOp).join(", ") : "—"))
            : esc(nomeOp(f.login_destino))}</td>
          <td style="padding:4px">${f.tipo === "corretores" ? "🏘️ CRECI" : "🎓 Talentos"}</td>
          <td style="padding:4px">${esc(dt(f.ultima_sync))}</td>
          <td style="padding:4px">${f.total_importados || 0}</td>
          <td style="padding:4px"><button class="ghost fpEdit" data-id="${esc(f.id)}" style="padding:4px 8px;font-size:11px">✏️ Editar</button></td>
          <td style="padding:4px"><button class="ghost fpDel" data-id="${esc(f.id)}" data-nome="${esc(f.nome || "")}" style="padding:4px 8px;font-size:11px;color:#b00">🗑️</button></td>
        </tr>`).join("") + "</tbody></table>";
    box._fontes = fontes;
    box.querySelectorAll(".fpEdit").forEach(b => b.addEventListener("click", () => fpEditar(b.dataset.id)));
    box.querySelectorAll(".fpDel").forEach(b => b.addEventListener("click", () => fpExcluir(b.dataset.id, b.dataset.nome)));
  } catch (e) {
    box.innerHTML = `<small style="color:#b00">⚠️ ${esc(e.message)}${/could not find|does not exist|PGRST202/i.test(e.message) ? " — rode o SQL FONTES_1_planilha no Supabase do Coletor." : ""}</small>`;
  }
}
function fpEditar(id) {
  const fontes = $("fpLista")._fontes || [];
  const f = fontes.find(x => String(x.id) === String(id));
  if (!f) return;
  $("fpId").value = f.id;
  if ($("fpModo")) $("fpModo").value = (f.modo === "pool") ? "pool" : "destino";
  _fpPool = Array.isArray(f.pool_logins) ? f.pool_logins.slice() : [];
  fpPoolRender(); fpModoToggle();
  $("fpOperador").value = f.login_destino || "";
  $("fpNome").value = f.nome || "";
  $("fpTipo").value = f.tipo || "talentos";
  $("fpLink").value = f.sheet_id || "";
  $("fpAba").value = f.aba || "";
  $("fpColNome").value = f.col_nome || "";
  $("fpColTel").value = f.col_telefone || "";
  $("fpColCidade").value = f.col_cidade || "";
  $("fpColProf").value = f.col_profissao || "";
  $("fpColInt").value = f.col_interesse || "";
  $("fpLinkVaga").value = f.link_vaga || "";
  $("fpEmpresa").value = fpEmpresaDoOperador(f.login_destino);
  $("fpAtivo").checked = f.ativo !== false;
  $("btnFpSalvar").textContent = "💾 Salvar alterações";
  $("fpMsg").textContent = "Editando “" + (f.nome || "fonte") + "”. Altere e salve.";
  $("cardFontesPlanilha").scrollIntoView({ behavior: "smooth", block: "start" });
}
async function fpSalvar() {
  const msg = $("fpMsg");
  const modo = ($("fpModo") && $("fpModo").value === "pool") ? "pool" : "destino";
  const login = $("fpOperador").value;
  const sheetId = fpExtrairSheetId($("fpLink").value);
  if (modo === "pool") {
    if (!_fpPool.length) { msg.textContent = "❌ Adicione ao menos 1 operador na fila compartilhada."; return; }
  } else if (!login) { msg.textContent = "❌ Escolha a operação de destino."; return; }
  if (!sheetId) { msg.textContent = "❌ Cole o link da planilha do Google (ou o ID dela)."; return; }
  if (!$("fpAba").value.trim()) { msg.textContent = "❌ Informe o nome da aba."; return; }
  if (!$("fpColNome").value.trim() || !$("fpColTel").value.trim()) { msg.textContent = "❌ Mapeie ao menos as colunas de Nome e Telefone."; return; }
  const fonte = {
    id: $("fpId").value || null,
    modo: modo,
    login_destino: modo === "pool" ? "" : login,
    pool_logins: modo === "pool" ? _fpPool : [],
    nome: $("fpNome").value.trim(),
    sheet_id: sheetId,
    aba: $("fpAba").value.trim(),
    col_nome: $("fpColNome").value.trim(),
    col_telefone: $("fpColTel").value.trim(),
    col_cidade: $("fpColCidade").value.trim(),
    col_profissao: $("fpColProf").value.trim(),
    col_interesse: $("fpColInt").value.trim(),
    link_vaga: $("fpLinkVaga").value.trim(),
    tipo: $("fpTipo").value || "talentos",
    ativo: $("fpAtivo").checked
  };
  const empresa = $("fpEmpresa").value.trim();
  const btn = $("btnFpSalvar");
  btn.disabled = true;
  try {
    const r = await rpc("rpc_admin_fonte_salvar", { p_admin_password: ADMIN_PASS, p_fonte: fonte });
    if (!r || !r.ok) throw new Error((r && r.error) || "Falhou");
    // Nome da empresa fica no cadastro do operador (vira {empresa} na mensagem).
    // Só no modo destino (1 operador); no pool o {empresa} é por operador.
    if (empresa && login) {
      await rpc("rpc_admin_set_empresa_msg", { p_admin_password: ADMIN_PASS, p_login: login, p_empresa: empresa })
        .then(x => { if (x && x.ok) { const u = (USUARIOS_COLETOR_CACHE || []).find(y => y.login === login); if (u) u.empresa_msg = empresa; } })
        .catch(() => {});
    }
    msg.textContent = "✅ Salvo. O robô vai ler essa planilha na próxima rodada (até 10 min).";
    fpLimparForm();
    fpCarregarLista();
  } catch (e) { msg.textContent = "⚠️ " + e.message; }
  btn.disabled = false;
}
async function fpExcluir(id, nome) {
  if (!confirm(`Excluir a fonte “${nome || id}”?\n\nA planilha em si não é apagada — só paramos de ler ela. Os contatos que já entraram na fila continuam lá.`)) return;
  try {
    const r = await rpc("rpc_admin_fonte_excluir", { p_admin_password: ADMIN_PASS, p_id: Number(id) });
    if (!r || !r.ok) throw new Error((r && r.error) || "Falhou");
    fpCarregarLista();
  } catch (e) { alert("⚠️ " + e.message); }
}
$("btnFpSalvar")?.addEventListener("click", fpSalvar);
$("btnFpLimpar")?.addEventListener("click", fpLimparForm);
$("fpModo")?.addEventListener("change", fpModoToggle);
$("btnFpPoolAdd")?.addEventListener("click", fpPoolAdd);
$("fpOperador")?.addEventListener("focus", fpPreencherOperadores);
$("fpOperador")?.addEventListener("change", fpAutoEmpresa);

// ===== Máquinas (sinal de vida das extensões — SQL SAUDE_1) =====
let MAQUINAS_INTERVAL = null;
const COMANDO_DISPARO_PENDENTE = {}; // login -> comando enviado e ainda não confirmado pelo sinal de vida
const ONLINE_ATE_MIN = 10; // a extensão manda sinal a cada 3 min
let SAUDE_CACHE = {};        // login -> dados de saúde (da rpc_admin_saude) — alimenta a lista de operadores
let VERSAO_MAIS_NOVA = "0";  // maior versão vista, pra marcar extensões desatualizadas

// Preenche, na LISTA DE OPERADORES, o status ao vivo (online/offline + versão) e
// o botão Pausar/Retomar — com os dados já buscados pela Máquinas (um fetch só).
function aplicarStatusOperadores() {
  document.querySelectorAll(".opLive").forEach(el => {
    const m = SAUDE_CACHE[el.dataset.opLive];
    if (!m){ el.innerHTML = '<br><small style="color:#bbb" title="Extensão nunca enviou sinal (antiga ou nunca logada)">⚪ nunca conectou</small>'; return; }
    const nunca = m.minutos_sem_sinal == null;
    const on = !nunca && m.minutos_sem_sinal <= ONLINE_ATE_MIN;
    const sit = nunca ? '<small style="color:#bbb">⚪ nunca conectou</small>'
      : on ? '<small style="color:#1a7a3d;font-weight:700">🟢 online</small>'
      : `<small style="color:#c0392b;font-weight:700">🔴 offline</small> <small style="color:#999">(${tempoDesde(m.minutos_sem_sinal)})</small>`;
    const velha = m.versao && compararVersao(m.versao, VERSAO_MAIS_NOVA) < 0;
    const ver = m.versao ? (velha
      ? ` <small style="color:#b45309" title="Atualizar para ${esc(VERSAO_MAIS_NOVA)}">⚠️ v${esc(m.versao)}</small>`
      : ` <small style="color:#999">v${esc(m.versao)}</small>`) : '';
    // Última coleta + quantos entraram na fila (do destino) — fica à vista, sem abrir "Detalhes das máquinas".
    let coleta = '';
    if (m.ultima_coleta_em) {
      const q = new Date(m.ultima_coleta_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const prob = m.ultima_coleta_erro || m.ultima_coleta_falhas;
      const titulo = m.ultima_coleta_erro ? esc(m.ultima_coleta_erro) : `${m.ultima_coleta_encontrados || 0} achados · ${m.ultima_coleta_entregues || 0} na fila`;
      coleta = `<br><small style="color:${prob ? '#b45309' : '#1a7a3d'}" title="${titulo}">${prob ? '⚠️' : '📥'} coleta ${q} · ${m.ultima_coleta_entregues || 0} na fila</small>`;
    }
    el.innerHTML = '<br>' + sit + ver + coleta;
  });
  document.querySelectorAll(".opDisparo").forEach(el => {
    const login = el.dataset.opDisparo;
    const m = SAUDE_CACHE[login];
    if (!m || !m.versao || compararVersao(m.versao, "3.14.1") < 0){ el.innerHTML = ''; return; }
    const pend = COMANDO_DISPARO_PENDENTE[login];
    if ((pend === "PAUSAR_DISPARO" && m.disparo === "pausado") || (pend === "RETOMAR_DISPARO" && m.disparo === "rodando")) delete COMANDO_DISPARO_PENDENTE[login];
    if (COMANDO_DISPARO_PENDENTE[login]){
      el.innerHTML = `<small style="color:#92400e">⏳ ${COMANDO_DISPARO_PENDENTE[login] === "PAUSAR_DISPARO" ? "pausando" : "retomando"}…</small> `;
      return;
    }
    el.innerHTML = m.disparo === "rodando"
      ? `<button class="danger opDisparoBtn" data-login="${esc(login)}" data-tipo="PAUSAR_DISPARO" style="padding:4px 8px;font-size:11px">⏸ Pausar</button> `
      : `<button class="secondary opDisparoBtn" data-login="${esc(login)}" data-tipo="RETOMAR_DISPARO" style="padding:4px 8px;font-size:11px">▶️ ${m.disparo === "pausado" ? "Retomar" : "Iniciar"}</button> `;
  });
  document.querySelectorAll(".opDisparoBtn").forEach(b => b.addEventListener("click", async (e) => {
    e.stopPropagation();
    const login = b.dataset.login, pausar = b.dataset.tipo === "PAUSAR_DISPARO";
    const m = SAUDE_CACHE[login] || {};
    if (!confirm(`${pausar ? "Pausar" : "Retomar"} o disparo de ${m.nome || login}?\n\nA extensão recebe o comando em até 3 minutos (precisa estar online).`)) return;
    b.disabled = true;
    try {
      const r = await rpc("rpc_admin_definir_comando", { p_admin_password: ADMIN_PASS, p_login: login, p_comando: { tipo: b.dataset.tipo } });
      if (r && r.ok === false) throw new Error(r.error || "não enviado");
      COMANDO_DISPARO_PENDENTE[login] = b.dataset.tipo;
      setTimeout(() => { delete COMANDO_DISPARO_PENDENTE[login]; aplicarStatusOperadores(); loadMaquinas(); }, 4 * 60 * 1000);
      aplicarStatusOperadores();
    } catch (e) { alert("❌ " + e.message); b.disabled = false; }
  }));
}

// "Detalhes das máquinas" recolhido por padrão — o essencial (online, versão,
// pausar/retomar) já aparece na lista de operadores. Clique no título alterna.
document.getElementById("maquinasToggle")?.addEventListener("click", () => {
  const body = document.getElementById("maquinasBody");
  const chev = document.getElementById("maquinasChevron");
  if (!body) return;
  const aberto = body.style.display !== "none";
  body.style.display = aberto ? "none" : "";
  if (chev) chev.textContent = aberto ? "▸" : "▾";
});

function compararVersao(a, b) {
  const pa = String(a || "0").split(".").map(Number), pb = String(b || "0").split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}
function tempoDesde(min) {
  if (min == null) return "";
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} dias`;
}

async function loadMaquinas() {
  const tbody = $("listaMaquinas");
  if (!tbody) return;
  let r;
  try {
    r = await rpc("rpc_admin_saude", { p_admin_password: ADMIN_PASS });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7"><small>${/rpc_admin_saude|function|404/i.test(e.message) ? "Falta rodar o SQL SAUDE_1 no Supabase do Coletor." : esc(e.message)}</small></td></tr>`;
    return;
  }
  const lista = r.maquinas || [];
  const versaoMaisNova = lista.reduce((m, x) => x.versao && compararVersao(x.versao, m) > 0 ? x.versao : m, "0");
  // Alimenta a LISTA DE OPERADORES com o mesmo dado (um fetch só) e atualiza lá.
  SAUDE_CACHE = {}; lista.forEach(m => { SAUDE_CACHE[m.login] = m; });
  VERSAO_MAIS_NOVA = versaoMaisNova;
  aplicarStatusOperadores();
  let online = 0, atencao = 0;
  tbody.innerHTML = lista.map(m => {
    const nunca = m.minutos_sem_sinal == null;
    const on = !nunca && m.minutos_sem_sinal <= ONLINE_ATE_MIN;
    if (on) online++;
    const emBackoff = m.backoff_min != null && m.backoff_min > 0;
    const backoffSelo = emBackoff ? `<br><span class="selo logo" title="${esc(m.backoff_motivo || "Catho sem currículos")}">⏸ Backoff ${m.backoff_min} min</span>` : "";
    const situacao = (nunca ? '<span class="selo sem">⚪ Nunca conectou</span><br><small>extensão antiga ou não logada</small>'
      : on ? `<span class="selo ok">🟢 Online</span><br><small>${tempoDesde(m.minutos_sem_sinal)}${m.coletando ? " · coletando" : ""}</small>`
      : `<span class="selo vencido">🔴 Offline</span><br><small>último sinal ${tempoDesde(m.minutos_sem_sinal)}</small>`) + backoffSelo;
    const velha = m.versao && compararVersao(m.versao, versaoMaisNova) < 0;
    const versao = !m.versao ? "—" : velha ? `<span class="selo logo">⚠️ ${esc(m.versao)}</span><br><small>atualizar para ${esc(versaoMaisNova)}</small>` : esc(m.versao);
    const whats = m.whatsapp_aberto == null ? "—" : m.whatsapp_aberto ? "✅ aberto" : "❌ fechado";
    const disparo = !m.disparo ? "—"
      : m.disparo === "rodando" ? `▶️ rodando<br><small>fila: ${m.fila || 0}</small>`
      : m.disparo === "pausado" ? `⏸ pausado<br><small>${esc(m.pausa_motivo || "")}${m.fila ? " · fila: " + m.fila : ""}</small>`
      : `⏹ parado${m.fila ? `<br><small>fila: ${m.fila}</small>` : ""}`;
    // controle remoto (chega na máquina em até 3 min, como o "Rodar agora")
    if ((COMANDO_DISPARO_PENDENTE[m.login] === "PAUSAR_DISPARO" && m.disparo === "pausado")
      || (COMANDO_DISPARO_PENDENTE[m.login] === "RETOMAR_DISPARO" && m.disparo === "rodando")) delete COMANDO_DISPARO_PENDENTE[m.login];
    const pendente = COMANDO_DISPARO_PENDENTE[m.login];
    const controle = !m.versao || compararVersao(m.versao, "3.14.1") < 0 ? ""
      : pendente ? `<br><small style="color:#92400e">⏳ ${pendente === "PAUSAR_DISPARO" ? "pausando" : "retomando"}… (até 3 min)</small>`
      : m.disparo === "rodando"
        ? `<br><button class="danger disparoRemotoBtn" data-login="${esc(m.login)}" data-tipo="PAUSAR_DISPARO" style="padding:3px 8px;font-size:11px;margin-top:4px">⏸ Pausar</button>`
        : `<br><button class="secondary disparoRemotoBtn" data-login="${esc(m.login)}" data-tipo="RETOMAR_DISPARO" style="padding:3px 8px;font-size:11px;margin-top:4px">▶️ ${m.disparo === "pausado" ? "Retomar" : "Iniciar"}</button>`;
    let coleta = "—";
    if (m.ultima_coleta_em) {
      const quando = new Date(m.ultima_coleta_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      const problema = m.ultima_coleta_erro || m.ultima_coleta_falhas;
      coleta = `${problema ? "⚠️" : "✅"} ${quando}<br><small>${m.ultima_coleta_encontrados || 0} achados · ${m.ultima_coleta_entregues || 0} na fila${m.ultima_coleta_erro ? "<br>" + esc(m.ultima_coleta_erro) : ""}</small>`;
    }
    const filaCathoCell = m.fila_catho == null ? '<small style="color:#999">—</small>'
      : `<b>${m.fila_catho}</b>${m.fila_catho >= 10 ? '<br><small style="color:#888">cheia</small>' : (m.fila_catho === 0 ? '<br><small style="color:#888">vazia</small>' : '')}`;
    if (velha || emBackoff || (m.ultima_coleta_erro) || (on && m.whatsapp_aberto === false && m.disparo === "rodando")) atencao++;
    return `<tr data-maq="${esc(m.login)}" class="usoAbrir" title="Clique para ver o relatório de uso da extensão" style="cursor:pointer${USO_ABERTO === m.login ? ";background:#faf7fc" : ""}">
      <td><b>${esc(m.nome || m.login)}</b> <small style="color:#6C0070">📊 ${USO_ABERTO === m.login ? "fechar" : "uso"}</small><br><small>${esc(m.login)}${m.horario_coleta ? " · ⏰ " + esc(m.horario_coleta) : ""}</small></td>
      <td>${situacao}</td><td>${versao}</td><td>${whats}</td><td>${disparo}${controle}</td><td>${filaCathoCell}</td><td>${coleta}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="7"><small>Nenhum operador ativo.</small></td></tr>';
  // a linha toda abre/fecha o relatório; os botões da linha (Pausar/Iniciar) seguem só com a função deles
  tbody.querySelectorAll(".usoAbrir").forEach(tr => tr.addEventListener("click", (e) => {
    if (e.target.closest("button, a, select, input")) return;
    USO_ABERTO = USO_ABERTO === tr.dataset.maq ? null : tr.dataset.maq;
    loadMaquinas();
  }));
  if (USO_ABERTO) usoMostrar(tbody, lista.find(x => x.login === USO_ABERTO));
  tbody.querySelectorAll(".disparoRemotoBtn").forEach(b => b.addEventListener("click", async () => {
    const pausar = b.dataset.tipo === "PAUSAR_DISPARO";
    const m = lista.find(x => x.login === b.dataset.login) || {};
    if (!confirm(`${pausar ? "Pausar" : "Retomar"} o disparo de ${m.nome || b.dataset.login}?\n\nA extensão recebe o comando em até 3 minutos (precisa estar online).`)) return;
    b.disabled = true;
    try {
      const r = await rpc("rpc_admin_definir_comando", { p_admin_password: ADMIN_PASS, p_login: b.dataset.login, p_comando: { tipo: b.dataset.tipo } });
      if (r && r.ok === false) throw new Error(r.error || "não enviado");
      COMANDO_DISPARO_PENDENTE[b.dataset.login] = b.dataset.tipo;
      setTimeout(() => { delete COMANDO_DISPARO_PENDENTE[b.dataset.login]; loadMaquinas(); }, 4 * 60 * 1000);
      loadMaquinas();
    } catch (e) { alert("❌ " + e.message); b.disabled = false; }
  }));
  const resumo = $("maquinasResumo");
  if (resumo) resumo.innerHTML = `<span class="selo ok">🟢 ${online} online</span> <span class="selo sem">${lista.length - online} sem sinal agora</span>`
    + (atencao ? ` <span class="selo logo">⚠️ ${atencao} pedem atenção</span>` : "");
}

// Relatório de uso (SQL SAUDE_2): clicar no operador em "Máquinas" abre, logo
// abaixo da linha dele, os dias do período com a barra do dia (desligada /
// ligada / disparando, em blocos de 15 min) e o que ele fez em cada dia.
// O "atualiza a cada minuto" redesenha a tabela: o relatório volta do cache.
var USO_ABERTO = null, USO_DIAS = 7, USO_CACHE = {};
const USO_COR = ["#e5e7eb", "#fcd34d", "#22c55e"];
function usoHoras(min) {
  if (!min) return "—";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, "0") : ""}` : `${m} min`;
}
// Horário de funcionamento da ferramenta: a barra mostra só das 8h às 20h
// (blocos de 15 min 32 a 79). Fora disso ela não dispara; o que ficou ligado
// fora do horário aparece só como aviso ao lado.
const USO_INI = 32, USO_FIM = 80;
function usoForaMin(blocos) { return (blocos || []).filter(([i]) => i < USO_INI || i >= USO_FIM).length * 15; }
function usoNoHorarioMin(blocos) { return (blocos || []).filter(([i]) => i >= USO_INI && i < USO_FIM).length * 15; }
function usoEixo() {
  return `<div style="display:flex;justify-content:space-between;font-size:10px;color:#888;font-weight:400;min-width:220px">${[8, 10, 12, 14, 16, 18, 20].map(h => `<span>${h}h</span>`).join("")}</div>`;
}
function usoBarra(blocos, semRegistro) {
  if (semRegistro) return '<div style="height:14px;border-radius:4px;background:repeating-linear-gradient(45deg,#f3f4f6 0 6px,#fff 6px 12px);font-size:10px;color:#888;text-align:center;line-height:14px">sem registro</div>';
  const est = new Array(96).fill(0);
  (blocos || []).forEach(([i, e]) => { if (i >= 0 && i < 96) est[i] = e; });
  return `<div style="display:flex;height:14px;border-radius:4px;overflow:hidden;min-width:220px">${est.slice(USO_INI, USO_FIM).map((e, k) => { const i = k + USO_INI;
    return `<span style="flex:1;background:${USO_COR[e]};${k % 8 === 0 && k ? "box-shadow:inset 1px 0 #9ca3af;" : ""}" title="${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}"></span>`; }).join("")}</div>`;
}
// Monta o HTML do relatório de uso (reutilizado pela Máquinas E pela lista de
// Operadores). Busca com cache por login+dias. Lança erro se o SQL não existir.
async function usoRelatorioHtml(login, nome, dias) {
  const chave = login + "|" + dias;
  let r = USO_CACHE[chave];
  if (!r || Date.now() - r._em > 5 * 60 * 1000) {
    r = await rpc("rpc_admin_uso_operador", { p_admin_password: ADMIN_PASS, p_login: login, p_dias: dias });
    if (!r || !r.ok) throw new Error((r && r.error) || "sem resposta");
    r._em = Date.now(); USO_CACHE[chave] = r;
  }
  const L = r.linhas || [];
  const desde = r.historico_desde ? r.historico_desde.slice(6, 10) + "-" + r.historico_desde.slice(3, 5) + "-" + r.historico_desde.slice(0, 2) : null;
  const soma = k => L.reduce((s, x) => s + (x[k] || 0), 0);
  const env = soma("enviadas"), resp = soma("respostas");
  const diasLigada = L.filter(x => x.min_ligada > 0).length;
  const noHorario = L.reduce((t, x) => t + usoNoHorarioMin(x.blocos), 0);
  const pilula = (t, cor) => `<span style="display:inline-block;background:${cor || "#f1ecf4"};color:#3b0a40;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:700;margin:0 4px 4px 0">${t}</span>`;
  const nomeDia = d => new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
  return `
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
      <b style="font-size:13px">📊 Uso da extensão — ${esc(nome || login)}</b>
      <select class="usoDias" style="width:auto;padding:3px 6px;font-size:12px">${[7, 14, 30, 60, 90].map(n => `<option value="${n}" ${n === dias ? "selected" : ""}>últimos ${n} dias</option>`).join("")}</select>
    </div>
    <div>${pilula(`🖥 ligada ${usoHoras(noHorario)} no horário (8h–20h) em ${diasLigada} de ${L.length} dias`)}${pilula(`▶️ disparando ${usoHoras(soma("min_disparando"))}`, "#dcfce7")}${pilula(`✉️ ${env} enviadas`)}${pilula(`💬 ${resp} respostas${env ? ` (${Math.round(resp * 100 / env)}%)` : ""}`)}${pilula(`🏷 ${soma("qualificados")} qualificados`)}${pilula(`📄 ${soma("propostas")} propostas`)}${pilula(`📅 ${soma("agendados")} agendados`)}</div>
    <small style="color:#666">Barra do dia, no horário de funcionamento (8h às 20h): <span style="color:#9ca3af">■</span> desligada · <span style="color:#d97706">■</span> ligada sem disparar · <span style="color:#16a34a">■</span> disparando (WhatsApp aberto). ${desde ? `Registro de ligada/desligada desde ${esc(r.historico_desde)}; antes disso só as ações.` : "Registro de ligada/desligada começa agora; os dias anteriores mostram só as ações."}</small>
    <table style="margin-top:6px">
      <thead><tr><th>Dia</th><th style="width:40%">${usoEixo()}</th><th>Ligada (8h–20h)</th><th>Disparando</th><th>Enviadas</th><th>Respostas</th><th>Qualificou</th><th>Propostas</th><th>Agendou</th></tr></thead>
      <tbody>${L.map(x => {
        const sem = !x.blocos.length && (!desde || x.dia < desde);
        return `<tr>
        <td style="white-space:nowrap">${esc(nomeDia(x.dia))}</td>
        <td>${usoBarra(x.blocos, sem)}</td>
        <td style="white-space:nowrap">${sem ? "—" : usoHoras(usoNoHorarioMin(x.blocos))}${x.primeiro ? `<br><small>${esc(x.primeiro)}–${esc(x.ultimo)}</small>` : ""}${usoForaMin(x.blocos) ? `<br><small style="color:#999">+${usoHoras(usoForaMin(x.blocos))} fora do horário</small>` : ""}</td>
        <td>${sem ? "—" : usoHoras(x.min_disparando)}</td>
        <td>${x.enviadas || "—"}</td><td>${x.respostas || "—"}</td><td>${x.qualificados || "—"}</td><td>${x.propostas || "—"}</td><td>${x.agendados || "—"}</td>
      </tr>`; }).join("")}</tbody>
    </table>`;
}
async function usoMostrar(tbody, m) {
  const linha = tbody.querySelector(`tr[data-maq="${CSS.escape(USO_ABERTO)}"]`);
  if (!linha) return;
  const tr = document.createElement("tr");
  tr.innerHTML = '<td colspan="7" style="background:#faf7fc"><small>Carregando o relatório…</small></td>';
  linha.after(tr);
  try {
    const html = await usoRelatorioHtml(USO_ABERTO, (m && m.nome) || USO_ABERTO, USO_DIAS);
    if (!tr.isConnected) return;
    tr.firstElementChild.innerHTML = html;
    tr.querySelector(".usoDias")?.addEventListener("change", e => { USO_DIAS = parseInt(e.target.value, 10) || 7; loadMaquinas(); });
  } catch (e) {
    tr.firstElementChild.innerHTML = `<small>${/rpc_admin_uso_operador|function|404/i.test(e.message) ? "Falta rodar o SQL SAUDE_2 no Supabase do Coletor." : esc(e.message)}</small>`;
  }
}

// ===== Uso da extensão NA LISTA DE OPERADORES (mesmo relatório da Máquinas) =====
var OP_USO_DIAS = 7;
async function preencherUsoOperador(login, nome) {
  const row = document.querySelector(`tr.usoRow[data-uso-row="${CSS.escape(login)}"]`);
  if (!row) return;
  const cell = row.firstElementChild;
  cell.innerHTML = '<small>Carregando o relatório…</small>';
  try {
    cell.innerHTML = await usoRelatorioHtml(login, nome, OP_USO_DIAS);
    cell.querySelector(".usoDias")?.addEventListener("change", e => { OP_USO_DIAS = parseInt(e.target.value, 10) || 7; preencherUsoOperador(login, nome); });
  } catch (e) {
    cell.innerHTML = `<small>${/rpc_admin_uso_operador|function|404/i.test(e.message) ? "Falta rodar o SQL SAUDE_2 no Supabase do Coletor." : esc(e.message)}</small>`;
  }
}
function toggleUsoOperador(login, nome) {
  const row = document.querySelector(`tr.usoRow[data-uso-row="${CSS.escape(login)}"]`);
  if (!row) return;
  const estaAberto = !row.classList.contains("hide");
  document.querySelectorAll("tr.usoRow").forEach(r => r.classList.add("hide"));
  if (estaAberto) return; // clicou de novo = fecha
  row.classList.remove("hide");
  preencherUsoOperador(login, nome);
}

// Resposta visual a todo clique em botão (pulso rápido) — o "carregando" é o
// disabled que cada ação já liga enquanto espera o servidor (ver CSS).
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("button");
  if (!b || b.disabled) return;
  b.classList.remove("clicado");
  void b.offsetWidth; // reinicia a animação
  b.classList.add("clicado");
}, true);

// ===== Imóveis da rede (SQL REDE_1): lançamentos que aparecem no site de todos os profissionais da região =====
const RD_ZONAS = [["NORTE", "Zona Norte"], ["SUL", "Zona Sul"], ["LESTE", "Zona Leste"], ["OESTE", "Zona Oeste"], ["CENTRO", "Centro"]];
let RD = { itens: [], ed: null };
const rdSlug = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
async function loadRede() {
  const card = $("cardRede");
  if (!card) return;
  let d;
  try { d = await rpc("rpc_admin_rede", { p_admin_password: ADMIN_PASS }); } catch (_) { return; } // banco sem o REDE_1
  if (!d || !d.ok || !d.pode_editar) { card.classList.add("hide"); return; }
  card.classList.remove("hide");
  RD.itens = d.itens || [];
  $("rdCidades").innerHTML = (d.cidades || []).map(c => `<option value="${esc(c.cidade)}">${c.sites} site${c.sites === 1 ? "" : "s"} no ar</option>`).join("");
  rdLista();
  rdParceiros();
}
// Parceiros (SQL REDE_2): cada construtora recebe um link /parceiro?t=... para alimentar os empreendimentos dela.
async function rdParceiros() {
  const box = $("rdParceiros");
  let d;
  try { d = await rpc("rpc_admin_parceiros", { p_admin_password: ADMIN_PASS }); } catch (_) { box.parentElement.style.display = "none"; return; } // banco sem o REDE_2
  if (!d || !d.ok || !d.pode_editar) { box.parentElement.style.display = "none"; return; }
  box.parentElement.style.display = "";
  const ps = d.parceiros || [];
  const telFmt = (t) => { const x = String(t || "").replace(/^55/, ""); return x.length >= 10 ? `(${x.slice(0, 2)}) ${x.slice(2, -4)}-${x.slice(-4)}` : x; };
  box.innerHTML = ps.length ? ps.map(p => `<div style="display:flex;gap:8px;align-items:center;padding:5px 0;border-top:1px solid #eee;flex-wrap:wrap;${p.ativo ? "" : "opacity:.55"}">
      <div style="flex:1;min-width:140px"><b style="font-size:13px">${esc(p.nome)}</b>${p.whatsapp ? ` <small style="color:#666">· ${esc(telFmt(p.whatsapp))}</small>` : ""}</div>
      <small>${p.publicados} no ar${p.aguardando ? ` · <b style="color:#b45309">${p.aguardando} aguardando</b>` : ""}</small>
      ${"leads_mes" in p ? `<button class="ghost" data-pc-lim="${p.id}" title="Limite de leads por mês">📊 ${contaLimite(p.leads_mes, p.limite_leads)} leads</button>` : ""}
      <a class="ghost" href="https://www.rhimob.com.br/parceiro/${esc(p.slug)}" target="_blank" rel="noopener" style="font-size:12px">👀 Ver site</a>
      <button class="ghost" data-pc-link="${esc(p.token)}" title="Copiar o link de edição para mandar ao responsável">🔗 Copiar link de edição</button>
      <label style="display:flex;gap:4px;align-items:center;font-size:12px"><input type="checkbox" data-pc-ativo="${p.id}" data-pc-nome="${esc(p.nome)}" style="width:auto;margin:0"${p.ativo ? " checked" : ""}> ativo</label>
    </div>`).join("") : '<small style="color:#888">Nenhum parceiro ainda.</small>';
  box.querySelectorAll("[data-pc-link]").forEach(b => b.onclick = () => {
    const url = "https://www.rhimob.com.br/parceiro?t=" + b.dataset.pcLink;
    navigator.clipboard.writeText(url).then(() => { b.textContent = "✓ Copiado"; setTimeout(() => { b.textContent = "🔗 Copiar link de edição"; }, 1800); }, () => prompt("Copie o link:", url));
  });
  box.querySelectorAll("[data-pc-lim]").forEach(b => b.onclick = async () => {
    const p = ps.find(x => String(x.id) === b.dataset.pcLim); if (!p) return;
    const v = pedirLimite(`Limite de LEADS por mês para ${p.nome}`, p.limite_leads); if (v === undefined) return;
    const r = await rpc("rpc_admin_parceiro_limite", { p_admin_password: ADMIN_PASS, p_id: p.id, p_leads: v == null ? -1 : v }).catch(e => ({ ok: false, error: e.message }));
    if (!r.ok) { alert(r.error || "Não consegui salvar"); return; }
    rdParceiros();
  });
  box.querySelectorAll("[data-pc-ativo]").forEach(cb => cb.onchange = async () => {
    const r = await rpc("rpc_admin_parceiro_salvar", { p_admin_password: ADMIN_PASS, p_nome: cb.dataset.pcNome, p_id: +cb.dataset.pcAtivo, p_ativo: cb.checked }).catch(e => ({ ok: false, error: e.message }));
    if (!r.ok) { alert(r.error || "Não consegui salvar"); cb.checked = !cb.checked; return; }
    loadRede();
  });
}
// Criar o site da construtora: igual ao do corretor (nome + WhatsApp do responsável).
$("btnParceiroNovo")?.addEventListener("click", async () => {
  const nome = $("pcNome").value.trim(), tel = $("pcTel").value.trim();
  if (!nome || !tel) { alert("Preencha o nome do site e o WhatsApp do responsável."); return; }
  const btn = $("btnParceiroNovo"); btn.disabled = true;
  const r = await rpc("rpc_admin_parceiro_salvar", { p_admin_password: ADMIN_PASS, p_nome: nome, p_whatsapp: tel }).catch(e => ({ ok: false, error: e.message }));
  btn.disabled = false;
  if (!r.ok) { alert(/function|404|p_whatsapp/i.test(r.error || "") ? "Falta rodar o SQL REDE_3 no Supabase do Coletor." : "❌ " + (r.error || "Não consegui criar")); return; }
  const edicao = "https://www.rhimob.com.br/parceiro?t=" + r.token, site = "https://www.rhimob.com.br/parceiro/" + r.slug;
  navigator.clipboard.writeText(edicao).catch(() => {});
  $("pcResultado").innerHTML = `✅ Site criado. Link de edição (já copiado, mande para o responsável): <a href="${esc(edicao)}" target="_blank" rel="noopener">${esc(edicao)}</a> · Site: <a href="${esc(site)}" target="_blank" rel="noopener">${esc(site)}</a>`;
  $("pcNome").value = ""; $("pcTel").value = "";
  loadRede();
});
function rdStatus(it) {
  if (it.status === "EM_ANALISE") return ' <span style="background:#fff4e0;color:#8a5300;font-size:11px;font-weight:700;border-radius:999px;padding:1px 8px">⏳ Novo, aguardando aprovação</span>';
  if (it.status === "RECUSADO") return ` <span style="background:#fde8e8;color:#9b1c1c;font-size:11px;font-weight:700;border-radius:999px;padding:1px 8px">Recusado${it.nota_admin ? ": " + esc(it.nota_admin) : ""}</span>`;
  if (it.pendente) return ' <span style="background:#fff4e0;color:#8a5300;font-size:11px;font-weight:700;border-radius:999px;padding:1px 8px">⏳ Alteração aguardando aprovação</span>';
  return "";
}
function rdLista() {
  const L = $("rdLista");
  if (!RD.itens.length) { L.innerHTML = '<small style="color:#888">Nenhum empreendimento ainda. Cadastre o primeiro e ele já aparece nos sites da cidade.</small>'; return; }
  L.innerHTML = RD.itens.map((it, i) => {
    // o que espera aprovação aparece na versão que o parceiro mandou
    const a = (it.pendente && it.pendente.album) || it.album || {}, cid = (it.pendente && it.pendente.cidade) || it.cidade;
    const zonas = ((it.pendente && it.pendente.zonas) || it.zonas || []).map(z => (RD_ZONAS.find(x => x[0] === z) || [z, z])[1]).join(", ");
    const aguarda = it.status === "EM_ANALISE" || !!it.pendente;
    return `<div style="display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid #eee;flex-wrap:wrap;${it.ativo ? "" : "opacity:.55"}${aguarda ? ";background:#fffaf0" : ""}">
      <img src="${esc((a.fotos || [])[0] || "")}" alt="" style="width:64px;height:48px;object-fit:cover;border-radius:6px;background:#f1eaf5;flex-shrink:0">
      <div style="flex:1;min-width:200px">
        <b>${esc(a.titulo || "Sem nome")}</b>${it.construtora ? ` <small style="color:#666">· ${esc(it.construtora)}</small>` : ""}${rdStatus(it)}<br>
        <small>📍 ${esc(cid)}${zonas ? " — " + esc(zonas) : ""} · aparece em <b>${it.sites}</b> site${it.sites === 1 ? "" : "s"} · 💬 ${it.cliques} clique${it.cliques === 1 ? "" : "s"}${it.cliques ? ` (${it.cliques_30d} em 30 dias)` : ""}${it.privado && Object.keys(it.privado).length ? " · 🔒 com material de vendas" : ""}</small>
      </div>
      ${aguarda ? `<button class="secondary" data-rd-ok="${i}" title="Publicar como está">✓ Aprovar</button><button class="ghost" data-rd-nao="${i}">✕ Recusar</button>` : ""}
      <label style="display:flex;gap:4px;align-items:center;font-size:12px;white-space:nowrap"><input type="checkbox" data-rd-ativo="${i}" style="width:auto;margin:0"${it.ativo ? " checked" : ""}> no ar</label>
      <button class="ghost" data-rd-ed="${i}" title="Editar">✎</button>
      <button class="ghost" data-rd-del="${i}" title="Apagar">🗑</button>
    </div>`;
  }).join("");
  L.querySelectorAll("[data-rd-ed]").forEach(b => b.onclick = () => rdAbrir(RD.itens[+b.dataset.rdEd]));
  L.querySelectorAll("[data-rd-del]").forEach(b => b.onclick = async () => {
    const it = RD.itens[+b.dataset.rdDel];
    if (!confirm(`Apagar "${(it.album || {}).titulo}"? Ele some do site de todos os profissionais.`)) return;
    const r = await rpc("rpc_admin_rede_excluir", { p_admin_password: ADMIN_PASS, p_id: it.id }).catch(e => ({ ok: false, error: e.message }));
    if (!r.ok) { alert(r.error || "Não consegui apagar"); return; }
    loadRede();
  });
  L.querySelectorAll("[data-rd-ativo]").forEach(cb => cb.onchange = async () => {
    const it = RD.itens[+cb.dataset.rdAtivo];
    const r = await rpc("rpc_admin_rede_salvar", { p_admin_password: ADMIN_PASS, p_item: { id: it.id, so_ativo: cb.checked } }).catch(e => ({ ok: false, error: e.message }));
    if (!r.ok) { alert(r.error || "Não consegui salvar"); cb.checked = !cb.checked; return; }
    loadRede();
  });
  const aprovar = async (it, sim) => {
    let nota = null;
    if (!sim) { nota = prompt("Motivo (o parceiro vê no painel dele):", ""); if (nota === null) return; }
    const r = await rpc("rpc_admin_rede_aprovar", { p_admin_password: ADMIN_PASS, p_id: it.id, p_aprovar: sim, p_nota: nota }).catch(e => ({ ok: false, error: e.message }));
    if (!r.ok) { alert(r.error || "Não consegui"); return; }
    avisarCelulares();
    loadRede();
  };
  L.querySelectorAll("[data-rd-ok]").forEach(b => b.onclick = () => aprovar(RD.itens[+b.dataset.rdOk], true));
  L.querySelectorAll("[data-rd-nao]").forEach(b => b.onclick = () => aprovar(RD.itens[+b.dataset.rdNao], false));
}
function rdZonasRender() {
  const sp = rdSlug($("rdCidade").value) === "sao-paulo";
  $("rdZonasBox").style.display = sp ? "" : "none";
  $("rdZonas").innerHTML = RD_ZONAS.map(([z, t]) => {
    const on = RD.ed.zonas.includes(z);
    return `<button type="button" class="${on ? "secondary" : "ghost"}" data-rd-zona="${z}" style="padding:4px 10px">${on ? "✓ " : ""}${t}</button>`;
  }).join("");
  $("rdZonas").querySelectorAll("[data-rd-zona]").forEach(b => b.onclick = () => {
    const z = b.dataset.rdZona, i = RD.ed.zonas.indexOf(z);
    if (i >= 0) RD.ed.zonas.splice(i, 1); else RD.ed.zonas.push(z);
    rdZonasRender();
  });
}
// A capa é a primeira foto do álbum (igual ao site do corretor); a galeria são as demais.
function rdFotosRender() {
  const fotos = RD.ed.album.fotos, capa = fotos[0];
  $("rdCapa").innerHTML = capa
    ? `<div style="position:relative;width:200px;height:150px"><img src="${esc(capa)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:8px">
        <button type="button" data-rd-tirar="0" title="Tirar a capa" style="position:absolute;right:4px;bottom:4px;padding:0 6px">✕</button></div>`
    : '<div style="width:200px;height:150px;border:1px dashed #d8c7df;border-radius:8px;display:grid;place-items:center;color:#999;font-size:12px;background:#fff">Sem capa</div>';
  $("btnRedeCapa").textContent = capa ? "Trocar capa" : "Escolher capa";
  $("rdFotos").innerHTML = fotos.slice(1).map((u, j) => { const k = j + 1; return `<div style="position:relative;width:96px;height:72px">
      <img src="${esc(u)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:6px">
      <div style="position:absolute;right:2px;bottom:2px;display:flex;gap:2px">
        <button type="button" data-rd-capa="${k}" title="Usar como capa" style="padding:0 5px">★</button>
        <button type="button" data-rd-tirar="${k}" title="Tirar" style="padding:0 5px">✕</button>
      </div></div>`; }).join("") || '<small style="color:#888">Nenhuma foto na galeria ainda.</small>';
  $("rdForm").querySelectorAll("[data-rd-tirar]").forEach(b => b.onclick = () => { fotos.splice(+b.dataset.rdTirar, 1); rdFotosRender(); });
  $("rdForm").querySelectorAll("[data-rd-capa]").forEach(b => b.onclick = () => { const f = fotos.splice(+b.dataset.rdCapa, 1)[0]; fotos.unshift(f); rdFotosRender(); });
}
function rdContaDesc() {
  const n = $("rdDesc").value.length, falta = 600 - n;
  $("rdDescConta").textContent = `${n} de 600 caracteres — ${falta ? "faltam " + falta : "limite atingido"}`;
  $("rdDescConta").style.color = falta <= 50 ? "#b45309" : "#888";
}
function rdAbrir(it) {
  // Alteração do parceiro esperando aprovação: abre a versão nova (salvar aqui = aprovar com os seus ajustes).
  const pend = (it && it.pendente) || null;
  const a = (pend && pend.album) || (it && it.album) || {}, p = (it && it.privado) || {};
  RD.ed = { id: it ? it.id : null, ativo: it ? it.ativo : true, ordem: it ? it.ordem : 0, zonas: [...((pend && pend.zonas) || (it && it.zonas) || [])],
            album: { ...a, fotos: [...(a.fotos || [])] } };
  $("rdTitulo").value = a.titulo || ""; $("rdConstrutora").value = (it && it.construtora) || ""; $("rdCidade").value = (pend && pend.cidade) || (it && it.cidade) || "";
  $("rdConstrutora").disabled = !!(it && it.parceiro_id); // de parceiro: é sempre o nome do parceiro
  const tel = String(p.resp_whatsapp || "").replace(/^55/, "");
  $("rdPTabela").value = p.tabela_url || ""; $("rdPEspelho").value = p.espelho_url || ""; $("rdPCondicoes").value = p.condicoes || "";
  $("rdPComissao").value = p.comissao || ""; $("rdPNome").value = p.resp_nome || ""; $("rdPEmail").value = p.resp_email || "";
  $("rdPTel").value = tel.length >= 10 ? `(${tel.slice(0, 2)}) ${tel.slice(2, -4)}-${tel.slice(-4)}` : tel;
  $("rdFin").value = a.finalidade || ""; $("rdTipo").value = a.tipo || "";
  $("rdPreco").value = a.preco ? Number(a.preco).toLocaleString("pt-BR") : ""; $("rdBairro").value = a.bairro || "";
  $("rdDorm").value = a.dorm || ""; $("rdSuites").value = a.suites || ""; $("rdVagas").value = a.vagas || ""; $("rdArea").value = a.area || "";
  $("rdDesc").value = a.descricao || ""; $("rdMsg").textContent = "";
  $("rdForm").style.display = ""; $("btnRedeNovo").style.display = "none";
  rdZonasRender(); rdFotosRender(); rdContaDesc();
  $("rdForm").scrollIntoView({ behavior: "smooth", block: "center" }); $("rdTitulo").focus();
}
function rdFechar() { RD.ed = null; $("rdForm").style.display = "none"; $("btnRedeNovo").style.display = ""; }
// Mesma redução do painel do corretor (/meu-site): até 1600 px, JPEG.
function rdReduzir(file) {
  return new Promise((ok, falha) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); falha(new Error("Não consegui abrir essa imagem")); };
    img.src = url;
  });
}
$("btnRedeNovo")?.addEventListener("click", () => rdAbrir(null));
$("btnRedeCancelar")?.addEventListener("click", rdFechar);
$("rdCidade")?.addEventListener("input", () => RD.ed && rdZonasRender());
$("rdDesc")?.addEventListener("input", rdContaDesc);
// Mesmo seletor de arquivos para os dois botões: a capa entra na frente (a antiga vai para a galeria).
let rdParaCapa = false;
const rdEscolher = (capa) => { rdParaCapa = capa; const inp = $("rdArquivos"); inp.multiple = !capa; inp.value = ""; inp.click(); };
$("btnRedeCapa")?.addEventListener("click", () => rdEscolher(true));
$("btnRedeFotos")?.addEventListener("click", () => rdEscolher(false));
$("rdArquivos")?.addEventListener("change", async () => {
  const capa = rdParaCapa;
  const fs = [...($("rdArquivos").files || [])].slice(0, capa ? 1 : 30 - RD.ed.album.fotos.length);
  const b = $("btnRedeSalvar"); b.disabled = true; let erros = 0;
  for (let k = 0; k < fs.length; k++) {
    $("rdMsg").textContent = `Enviando foto ${k + 1} de ${fs.length}…`;
    try {
      const imagem = await rdReduzir(fs[k]);
      const d = await fetch("/api/site-foto", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ admin: ADMIN_PASS, imagem }) }).then(r => r.json());
      if (!d || !d.ok) throw new Error((d && d.error) || "Falha ao enviar");
      if (capa) RD.ed.album.fotos.unshift(d.url); else RD.ed.album.fotos.push(d.url);
      rdFotosRender();
    } catch (e) { erros++; $("rdMsg").textContent = "⚠️ " + e.message; }
  }
  b.disabled = false;
  if (!erros) $("rdMsg").textContent = fs.length ? "Fotos prontas — lembre de salvar" : "";
});
$("btnRedeSalvar")?.addEventListener("click", async () => {
  const v = (id) => $(id).value.trim();
  const item = { id: RD.ed.id, ativo: RD.ed.ativo, ordem: RD.ed.ordem, cidade: v("rdCidade"), construtora: v("rdConstrutora"),
    zonas: rdSlug(v("rdCidade")) === "sao-paulo" ? RD.ed.zonas : [],
    album: { titulo: v("rdTitulo"), fotos: RD.ed.album.fotos, legendas: RD.ed.album.legendas || [], finalidade: v("rdFin"), tipo: v("rdTipo"),
      preco: v("rdPreco").replace(/\D/g, ""), bairro: v("rdBairro"), dorm: v("rdDorm"), suites: v("rdSuites"), vagas: v("rdVagas"), area: v("rdArea"), descricao: v("rdDesc") },
    privado: { tabela_url: v("rdPTabela"), espelho_url: v("rdPEspelho"), condicoes: v("rdPCondicoes"), comissao: v("rdPComissao"),
      resp_nome: v("rdPNome"), resp_whatsapp: v("rdPTel"), resp_email: v("rdPEmail") } };
  const b = $("btnRedeSalvar"); b.disabled = true; $("rdMsg").textContent = "Salvando…";
  const r = await rpc("rpc_admin_rede_salvar", { p_admin_password: ADMIN_PASS, p_item: item }).catch(e => ({ ok: false, error: e.message }));
  b.disabled = false;
  if (!r.ok) { $("rdMsg").textContent = "⚠️ " + (r.error || "Não consegui salvar"); return; }
  avisarCelulares();
  rdFechar(); loadRede();
});

// Aprovação e cadastro geram avisos (SQL REDE_5): entrega já como notificação no celular.
function avisarCelulares() { fetch("/api/push-enviar", { method: "POST" }).catch(() => {}); }

// Limite de contatos por mês (SQL REDE_6): vazio = sem limite. Quando acaba, o
// painel da pessoa recebe um aviso para falar com a RH IMOB; o site segue no ar.
function contaLimite(qtd, lim) { return lim == null ? `${qtd || 0} / ∞` : `${qtd || 0} / ${lim}`; }
function limitesSiteHtml(s) {
  if (!("leads_mes" in s)) return "<small>—</small>"; // banco sem o REDE_6
  const ind = s.profissao === "IMOBILIARIA" || s.profissao === "GERENTE";
  const cheio = (q, l) => l != null && q >= l ? ' style="color:#b91c1c;font-weight:700"' : "";
  return `<small><span${cheio(s.leads_mes, s.limite_leads)}>Leads ${contaLimite(s.leads_mes, s.limite_leads)}</span>` +
    (ind ? `<br><span${cheio(s.indicacoes_mes, s.limite_indicacoes)}>Indicações ${contaLimite(s.indicacoes_mes, s.limite_indicacoes)}</span>` : "") +
    `</small><br><button type="button" class="ghost" data-site-lim="${s.id}" style="font-size:11px">⚙️ Limites</button>`;
}
// undefined = cancelou; null = sem limite; número = limite
function pedirLimite(titulo, atual) {
  const r = prompt(titulo + "\n(deixe vazio para sem limite)", atual == null ? "" : String(atual));
  if (r === null) return undefined;
  const n = parseInt(String(r).replace(/\D/g, ""), 10);
  return String(r).trim() === "" || isNaN(n) ? null : n;
}

// ===== 🧭 Central de links (SQL LINKS_1) =====
// Os links ficam no banco do Coletor (só com a senha de admin completa), não
// no código: o repositório do site é público.
let LINKS = [], LINK_EDITANDO = null;
async function loadLinks() {
  const box = $("lkLista");
  if (!box) return;
  try {
    const r = await rpc("rpc_admin_links", { p_admin_password: ADMIN_PASS });
    if (!r.ok) throw new Error(r.error || "erro");
    LINKS = r.links || [];
    renderLinks();
  } catch (e) {
    box.innerHTML = '<small style="color:#a11">Não carregou: ' + esc(e.message) + ' (falta rodar o SQL LINKS_1 no Coletor?)</small>';
  }
}
function renderLinks() {
  const box = $("lkLista");
  const q = ($("lkBusca").value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const lista = LINKS.filter(l => !q || norm(l.grupo + " " + l.titulo + " " + (l.descricao || "") + " " + l.url).includes(q));
  $("lkGrupos").innerHTML = [...new Set(LINKS.map(l => l.grupo))].map(g => '<option value="' + esc(g) + '">').join("");
  if (!lista.length) { box.innerHTML = "<small>Nenhum link" + (q ? " com essa busca" : "") + ".</small>"; return; }
  const grupos = {};
  lista.forEach(l => (grupos[l.grupo] = grupos[l.grupo] || []).push(l));
  box.innerHTML = Object.keys(grupos).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })).map(g => `
    <div style="margin-top:12px">
      <div style="font-weight:800;font-size:13px;color:#33165f;margin-bottom:6px">${esc(g)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px">
        ${grupos[g].map(l => `
          <div style="border:1px solid #e6e0ef;border-radius:10px;padding:9px 11px;background:#fff">
            <a href="${esc(l.url)}" target="_blank" rel="noopener" style="font-weight:700;color:#5b21b6;text-decoration:none">${esc(l.titulo)} ↗</a>
            ${l.descricao ? `<div style="font-size:12px;color:#6f6283;margin-top:2px">${esc(l.descricao)}</div>` : ""}
            <div style="display:flex;gap:6px;margin-top:6px">
              <button type="button" class="ghost lkCopiar" data-url="${esc(l.url)}" style="padding:2px 8px;font-size:11px">📋 Copiar</button>
              <button type="button" class="ghost lkEditar" data-id="${l.id}" style="padding:2px 8px;font-size:11px">✏️ Editar</button>
              <button type="button" class="ghost lkApagar" data-id="${l.id}" data-titulo="${esc(l.titulo)}" style="padding:2px 8px;font-size:11px;color:#a11">Apagar</button>
            </div>
          </div>`).join("")}
      </div>
    </div>`).join("");
}
function abrirFormLink(l) {
  LINK_EDITANDO = l ? l.id : null;
  $("lkGrupo").value = l ? l.grupo : ""; $("lkTitulo").value = l ? l.titulo : "";
  $("lkUrl").value = l ? l.url : ""; $("lkDesc").value = l ? (l.descricao || "") : "";
  $("lkForm").classList.remove("hide"); $("lkMsg").textContent = "";
  $("lkGrupo").focus();
}
$("lkBusca")?.addEventListener("input", renderLinks);
$("lkNovo")?.addEventListener("click", () => abrirFormLink(null));
$("lkCancelar")?.addEventListener("click", () => $("lkForm").classList.add("hide"));
$("lkSalvar")?.addEventListener("click", async () => {
  const atual = LINKS.find(l => l.id === LINK_EDITANDO);
  const r = await rpc("rpc_admin_link_salvar", { p_admin_password: ADMIN_PASS, p_id: LINK_EDITANDO,
    p_grupo: $("lkGrupo").value, p_titulo: $("lkTitulo").value, p_url: $("lkUrl").value.trim(),
    p_descricao: $("lkDesc").value, p_ordem: atual ? atual.ordem : 100 }).catch(e => ({ ok: false, error: e.message }));
  if (!r || !r.ok) { $("lkMsg").textContent = "❌ " + ((r && r.error) || "Não salvou"); return; }
  $("lkForm").classList.add("hide"); $("lkMsg").textContent = "✅ Link salvo.";
  loadLinks();
});
$("lkLista")?.addEventListener("click", async (e) => {
  const c = e.target.closest(".lkCopiar"), ed = e.target.closest(".lkEditar"), ap = e.target.closest(".lkApagar");
  if (c) { navigator.clipboard.writeText(c.dataset.url).then(() => { c.textContent = "✓ Copiado"; setTimeout(() => (c.textContent = "📋 Copiar"), 1500); }); }
  if (ed) abrirFormLink(LINKS.find(l => String(l.id) === ed.dataset.id));
  if (ap && confirm('Apagar o link "' + ap.dataset.titulo + '"?')) {
    const r = await rpc("rpc_admin_link_apagar", { p_admin_password: ADMIN_PASS, p_id: Number(ap.dataset.id) }).catch(() => null);
    if (r && r.ok) loadLinks(); else alert("Não apagou.");
  }
});

// ===== 🏢 Visão por empresa =====
// Agrupa, por conta_id, os usuários das três bases já carregadas:
// operadores da extensão, usuários da plataforma NT e do Banco de Corretores.
// Não busca nada novo no servidor — reaproveita os caches das outras abas.
function nomeEmpresa_(id) {
  if (!id) return "Sem empresa (RH IMOB / avulsos)";
  const a = CONTAS_CACHE.find(x => x.conta_id === id);
  if (a) return a.nome_conta || id;
  const b = CONTAS_RHI_CACHE.find(x => x.id === id);
  if (b) return b.nome_empresa || id;
  return id;
}
function renderPorEmpresa() {
  const box = document.getElementById("listaPorEmpresa");
  if (!box) return;
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  // Agrupa pelo NOME da empresa (normalizado), não pelo id: o mesmo cliente tem
  // um conta_id na plataforma/extensão e OUTRO id no Banco de Corretores CRECI
  // (projetos diferentes) — agrupar por id fazia a empresa aparecer duplicada.
  // Cada grupo guarda os dois ids (plataforma e CRECI) pros botões "+ Usuário"
  // usarem o id certo de cada base.
  const grupos = {};
  const g = (id, tipoId) => {
    const nome = nomeEmpresa_(id);
    const chave = id ? norm(nome) : "__sem_empresa__";
    const grp = grupos[chave] || (grupos[chave] = {
      nome: nome, operadores: [], plataforma: [], corretores: [], contaPlat: "", contaRhi: ""
    });
    if (id && tipoId === "plat" && !grp.contaPlat) grp.contaPlat = id;
    if (id && tipoId === "rhi" && !grp.contaRhi) grp.contaRhi = id;
    return grp;
  };
  (USUARIOS_COLETOR_CACHE || []).forEach(u => g(u.conta_id_plataforma, "plat").operadores.push(u));
  (USUARIOS_PLAT_CACHE || []).forEach(u => g(u.conta_id, "plat").plataforma.push(u));
  (USUARIOS_RHI_CACHE || []).forEach(u => g(u.conta_id, "rhi").corretores.push(u));

  const q = norm(document.getElementById("empBusca")?.value || "");
  let chaves = Object.keys(grupos).sort((a, b) => grupos[a].nome.localeCompare(grupos[b].nome, "pt-BR"));
  if (q) chaves = chaves.filter(k => norm(grupos[k].nome).includes(q));
  if (!chaves.length) { box.innerHTML = "<small>Nenhuma empresa" + (q ? " com essa busca" : " carregada ainda") + ".</small>"; return; }

  const ativoBadge = (ok) => ok === false ? ' <span style="color:#b91c1c;font-size:11px;font-weight:700">inativo</span>' : "";
  const linha = (tipo, label, chave, nomeU, sub, ativo) =>
    `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-top:1px solid #eee">
       <div style="min-width:0"><b>${esc(nomeU || "—")}</b> <span class="badge" style="font-size:9px">${label}</span>${ativoBadge(ativo)}<br><small style="color:#888">${esc(sub || "")}</small></div>
       <button type="button" class="ghost gerirBtn" data-tipo="${tipo}" data-chave="${esc(chave)}" style="padding:3px 9px;font-size:11px;white-space:nowrap">Gerir ↗</button>
     </div>`;

  box.innerHTML = chaves.map(k => {
    const grp = grupos[k];
    const tot = grp.operadores.length + grp.plataforma.length + grp.corretores.length;
    const corpo =
      grp.operadores.map(u => linha("operador", "extensão", u.login, u.nome_operador || u.login, u.login, !!u.ativo)).join("") +
      grp.plataforma.map(u => linha("plataforma", "Novos Talentos", u.usuario_id, u.nome, u.email_login, String(u.status || "").toUpperCase() === "ATIVO")).join("") +
      grp.corretores.map(u => linha("rhi", "Corretores CRECI", u.id, u.nome, u.email, String(u.status || "").toUpperCase() === "ATIVO")).join("");
    const btns = (grp.contaPlat || grp.contaRhi)
      ? `<div style="margin:6px 0 2px;display:flex;gap:6px;flex-wrap:wrap">`
        + (grp.contaPlat ? `<button type="button" class="secondary criarPlatBtn" data-conta="${esc(grp.contaPlat)}" style="padding:3px 9px;font-size:11px">+ Usuário Novos Talentos</button>` : "")
        + (grp.contaRhi ? `<button type="button" class="secondary criarRhiBtn" data-conta="${esc(grp.contaRhi)}" style="padding:3px 9px;font-size:11px">+ Usuário Corretores CRECI</button>` : "")
        + `</div>`
      : "";
    return `<details style="border:1px solid #e6e0ef;border-radius:10px;padding:8px 12px;margin-bottom:8px;background:#fff">
        <summary style="cursor:pointer;font-weight:800;color:#33165f">${esc(grp.nome)} <span style="color:#888;font-weight:600;font-size:12px">· ${tot} usuário(s) — ${grp.operadores.length} extensão · ${grp.plataforma.length} NT · ${grp.corretores.length} corretor</span></summary>
        ${btns}
        <div style="margin-top:4px">${corpo || "<small>Sem usuários.</small>"}</div>
      </details>`;
  }).join("");

  box.querySelectorAll(".gerirBtn").forEach(b => b.addEventListener("click", () => gerirUsuario_(b.dataset.tipo, b.dataset.chave)));
  box.querySelectorAll(".criarPlatBtn").forEach(b => b.addEventListener("click", () => criarNaEmpresa_("plataforma", b.dataset.conta)));
  box.querySelectorAll(".criarRhiBtn").forEach(b => b.addEventListener("click", () => criarNaEmpresa_("rhi", b.dataset.conta)));
}
function gerirUsuario_(tipo, chave) {
  const tab = tipo === "operador" ? "tabOperadores" : tipo === "plataforma" ? "tabNT" : "tabCreci";
  document.querySelector('.tab-btn[data-tab="' + tab + '"]')?.click();
  const sel = tipo === "operador"
    ? '#tabOperadores .editBtn[data-login="' + String(chave).replace(/"/g, '\\"') + '"]'
    : tipo === "plataforma"
      ? '#tabNT .puEditBtn[data-id="' + String(chave).replace(/"/g, '\\"') + '"]'
      : '#tabCreci .ruEditBtn[data-id="' + String(chave).replace(/"/g, '\\"') + '"]';
  setTimeout(() => {
    const el = document.querySelector(sel), tr = el && el.closest("tr");
    if (!tr) return;
    tr.scrollIntoView({ behavior: "smooth", block: "center" });
    const old = tr.style.backgroundColor;
    tr.style.transition = "background-color .3s";
    tr.style.backgroundColor = "#fff3cd";
    setTimeout(() => { tr.style.backgroundColor = old; }, 2200);
  }, 180);
}
function criarNaEmpresa_(tipo, contaId){
  if (tipo === "plataforma"){
    document.querySelector('.tab-btn[data-tab="tabNT"]')?.click();
    document.getElementById("btnLimparUsuarioPlataforma")?.click();
    setTimeout(() => { const sel = document.getElementById("puConta"); if (sel) sel.value = contaId; const n = document.getElementById("puNome"); if (n){ n.scrollIntoView({ behavior:"smooth", block:"center" }); n.focus(); } }, 200);
  } else {
    document.querySelector('.tab-btn[data-tab="tabCreci"]')?.click();
    document.getElementById("btnLimparUsuarioRhi")?.click();
    setTimeout(() => { const sel = document.getElementById("ruConta"); if (sel) sel.value = contaId; const n = document.getElementById("ruNome"); if (n){ n.scrollIntoView({ behavior:"smooth", block:"center" }); n.focus(); } }, 200);
  }
}
document.querySelector('.tab-btn[data-tab="tabEmpresas"]')?.addEventListener("click", renderPorEmpresa);
document.getElementById("empBusca")?.addEventListener("input", renderPorEmpresa);


// ===== 🗺️ Mercado por região: copiar o mapa de bairros e marcar as regiões =====
// Passos curtos (cada chamada faz um bloco) para não estourar o tempo do
// servidor: primeiro copia os bairros do Novos Talentos, depois marca os lugares.
$("btnSyncRegioes")?.addEventListener("click", async () => {
  const btn = $("btnSyncRegioes"), msg = $("syncRegioesMsg");
  const chamar = async (corpo) => {
    const r = await fetch("/api/mercado-sync-bairros", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ senha: ADMIN_PASS, ...corpo }) });
    const d = await r.json().catch(() => null);
    if (!d || !d.ok) throw new Error((d && d.error) || ("HTTP " + r.status));
    return d;
  };
  btn.disabled = true;
  try {
    let offset = 0, bairros = 0;
    while (offset != null) {
      msg.textContent = `⏳ Copiando o mapa de bairros… ${bairros} até agora`;
      const d = await chamar({ fase: "copiar", offset });
      bairros += d.copiados || 0;
      offset = d.proximo;
    }
    let apos = null, marcados = 0, fim = null;
    for (let i = 0; i < 400; i++) {
      msg.textContent = `⏳ ${bairros} bairros copiados. Marcando as regiões… ${marcados} lugares conferidos`;
      const d = await chamar({ fase: "marcar", apos });
      fim = d; marcados += d.feitos || 0;
      if (!d.feitos || !d.ultima) break;
      apos = d.ultima;
    }
    const f = (fim && fim.por_fonte) || {};
    msg.textContent = `✅ Pronto. ${bairros} bairros no mapa. ${fim ? fim.com_regiao : "?"} de ${fim ? fim.total : "?"} lugares com região ` +
      `(CEP: ${f.cep || 0} · bairro: ${f.bairro || 0} · localização: ${f.geo || 0} · sem região: ${f.sem || 0}).`;
  } catch (e) {
    msg.textContent = "❌ " + e.message;
  }
  btn.disabled = false;
});
