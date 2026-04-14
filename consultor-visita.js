(function () {
  "use strict";

  function getParam(name) {
    try {
      const url = new URL(window.location.href);
      let v = url.searchParams.get(name);
      if (v) return v;
      if (url.hash) {
        const hp = new URLSearchParams(url.hash.replace(/^#/, ""));
        v = hp.get(name);
        if (v) return v;
      }
      const m = window.location.href.match(new RegExp("[?&#]" + name + "=([^&#]*)", "i"));
      return m ? decodeURIComponent(m[1] || "") : null;
    } catch (_) {}
    return null;
  }

  function firstNonEmpty() {
    for (let i = 0; i < arguments.length; i++) {
      const v = arguments[i];
      if (v != null && String(v).trim() !== "") return v;
    }
    return null;
  }

  function montarUrlPublica(nomeArquivo, params) {
    const cfg = window.sbConfig || {};
    let basePath = String(cfg.basePath || "").trim();
    const origin = window.location.origin;
    if (!basePath) {
      const partes = (window.location.pathname || "/").split("/").filter(Boolean);
      if (partes.length > 0) basePath = "/" + partes[0];
    }
    if (basePath && !basePath.startsWith("/")) basePath = "/" + basePath;
    const base = origin + (basePath || "");
    const url = new URL(base.replace(/\/+$/, "") + "/" + String(nomeArquivo || "").replace(/^\/+/, ""));
    Object.entries(params || {}).forEach(function (kv) {
      if (kv[1] != null && String(kv[1]).trim() !== "") url.searchParams.set(kv[0], String(kv[1]));
    });
    return url.toString();
  }

  function escapeHtml(t) {
    return String(t || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showErr(msg) {
    const el = document.getElementById("cvErro");
    el.textContent = msg || "";
    el.style.display = "block";
    el.className = "status-box show error";
  }

  const cfg = window.sbConfig || {};
  const supabaseUrl = firstNonEmpty(cfg.url, cfg.supabaseUrl);
  const supabaseAnonKey = firstNonEmpty(cfg.anon, cfg.supabaseAnonKey);
  const companyId = getParam("c");
  const sessionToken = getParam("s");

  if (!window.supabase || !supabaseUrl || !supabaseAnonKey) {
    showErr("Configuração do portal não encontrada (config.js).");
    return;
  }
  if (!companyId || !sessionToken) {
    showErr("Link inválido. Inclua os parâmetros c= (empresa) e s= (sessão) no endereço.");
    return;
  }

  const sb = window.supabase.createClient(supabaseUrl, supabaseAnonKey);
  let bootstrap = null;
  let linkAssinaturaFull = "";
  let linkUploadFull = "";

  function fillSelect(sel, items, valueKey, labelFn) {
    const cur = sel.value;
    sel.innerHTML = "<option value=\"\">Selecione</option>";
    (items || []).forEach(function (it) {
      const opt = document.createElement("option");
      opt.value = it[valueKey] || "";
      opt.textContent = labelFn(it);
      sel.appendChild(opt);
    });
    if (cur) sel.value = cur;
  }

  function renderChamado(t) {
    const box = document.getElementById("cvChamado");
    box.innerHTML =
      "<div><span>Cliente</span><div>" + escapeHtml(t.client_name || "—") + "</div></div>" +
      "<div><span>Telefone</span><div>" + escapeHtml(t.client_phone || "—") + "</div></div>" +
      "<div><span>Descrição</span><div>" + escapeHtml(t.description || "—") + "</div></div>" +
      "<div><span>Status</span><div>" + escapeHtml(t.status || "—") + "</div></div>";
  }

  function setupGateChange() {
    const sel = document.getElementById("cvGate");
    sel.addEventListener("change", function () {
      const opt = sel.options[sel.selectedIndex];
      if (!opt || !opt.value) return;
      const w = opt.getAttribute("data-w");
      const h = opt.getAttribute("data-h");
      if (w) document.getElementById("cvLarg").value = w;
      if (h) document.getElementById("cvAlt").value = h;
    });
  }

  async function init() {
    const r = await sb.rpc("public_field_session_bootstrap", {
      p_company_id: companyId,
      p_token: sessionToken
    });

    const raw = r.data;
    const data = typeof raw === "string" ? (function () { try { return JSON.parse(raw); } catch (_) { return null; } })() : raw;

    if (r.error) {
      showErr("Erro: " + (r.error.message || String(r.error)));
      return;
    }
    if (!data || data.error) {
      showErr(data && data.error ? data.error : "Não foi possível carregar a sessão.");
      return;
    }
    if (!data.ok) {
      showErr("Sessão inválida.");
      return;
    }

    bootstrap = data;
    const t = data.ticket || {};
    renderChamado(t);

    const cust = data.customer;
    document.getElementById("cvNome").value = (cust && cust.name) || t.client_name || "";
    document.getElementById("cvDoc").value = (cust && cust.document) || "";
    document.getElementById("cvTel").value = (cust && cust.phone) || t.client_phone || "";
    document.getElementById("cvEmail").value = (cust && cust.email) || "";
    document.getElementById("cvEnd").value = (cust && cust.address) || "";

    const gates = data.catalog_gate_models || [];
    const motors = data.catalog_motorization_models || [];
    const selG = document.getElementById("cvGate");
    selG.innerHTML = "<option value=\"\">Selecione</option>";
    gates.forEach(function (g) {
      const opt = document.createElement("option");
      opt.value = g.id || "";
      opt.textContent = (g.name || "") + " (" + (g.gate_type || "") + ")";
      if (g.default_width_cm != null) opt.setAttribute("data-w", String(g.default_width_cm));
      if (g.default_height_cm != null) opt.setAttribute("data-h", String(g.default_height_cm));
      selG.appendChild(opt);
    });
    const selM = document.getElementById("cvMotor");
    selM.innerHTML = "<option value=\"\">Selecione</option>";
    motors.forEach(function (m) {
      const opt = document.createElement("option");
      opt.value = m.id || "";
      opt.textContent = m.name || "";
      selM.appendChild(opt);
    });

    const cg = data.customer_gate;
    if (cg) {
      if (cg.gate_model_id) selG.value = cg.gate_model_id;
      if (cg.motorization_model_id) selM.value = cg.motorization_model_id;
      if (cg.width_cm != null) document.getElementById("cvLarg").value = String(cg.width_cm);
      if (cg.height_cm != null) document.getElementById("cvAlt").value = String(cg.height_cm);
    }
    setupGateChange();

    const host = document.getElementById("cvUploadFrameHost");
    if (t.id && t.ticket_token) {
      linkUploadFull = montarUrlPublica("portal-upload.html", {
        company_id: companyId,
        ticket_id: t.id,
        ticket_token: t.ticket_token
      });
      host.innerHTML = "<div class=\"cv-iframe-wrap\"><iframe title=\"Anexos\" src=\"" + escapeHtml(linkUploadFull) + "\"></iframe></div>";
    } else {
      host.innerHTML = "<p class=\"cv-muted\">Este chamado ainda não tem token de anexos. Peça ao escritório para atualizar o chamado ou gere novamente o link do consultor em Chamados.</p>";
    }

    const ctt = data.contract;
    if (ctt && ctt.signature_token) {
      linkAssinaturaFull = montarUrlPublica("assinatura-contrato.html", { t: ctt.signature_token });
      document.getElementById("cvContratoBlock").style.display = "block";
      document.getElementById("cvLinkAssinatura").textContent = linkAssinaturaFull;
      document.getElementById("cvAbrirAssinatura").href = linkAssinaturaFull;
      document.getElementById("cvCopiarAssinatura").addEventListener("click", async function () {
        try {
          await navigator.clipboard.writeText(linkAssinaturaFull);
          alert("Link copiado.");
        } catch (_) {
          alert(linkAssinaturaFull);
        }
      });
    } else {
      document.getElementById("cvSemContrato").style.display = "block";
    }

    document.getElementById("cvMain").style.display = "block";

    document.getElementById("cvFormCliente").addEventListener("submit", async function (ev) {
      ev.preventDefault();
      const msg = document.getElementById("cvSaveMsg");
      msg.style.display = "none";

      const nome = document.getElementById("cvNome").value.trim();
      if (!nome) {
        msg.textContent = "Informe o nome do cliente.";
        msg.className = "status-box show error";
        msg.style.display = "block";
        return;
      }

      const payload = {
        p_company_id: companyId,
        p_token: sessionToken,
        p_name: nome,
        p_document: document.getElementById("cvDoc").value.trim() || null,
        p_phone: document.getElementById("cvTel").value.trim() || null,
        p_email: document.getElementById("cvEmail").value.trim() || null,
        p_address: document.getElementById("cvEnd").value.trim() || null,
        p_gate_model_id: document.getElementById("cvGate").value || null,
        p_motorization_model_id: document.getElementById("cvMotor").value || null,
        p_width_cm: document.getElementById("cvLarg").value ? Number(document.getElementById("cvLarg").value) : null,
        p_height_cm: document.getElementById("cvAlt").value ? Number(document.getElementById("cvAlt").value) : null
      };

      const btn = document.getElementById("cvBtnSalvar");
      btn.disabled = true;
      btn.textContent = "Salvando...";

      const ru = await sb.rpc("public_field_session_upsert_customer_gate", payload);
      const du = typeof ru.data === "string" ? (function () { try { return JSON.parse(ru.data); } catch (_) { return null; } })() : ru.data;

      btn.disabled = false;
      btn.textContent = "Salvar cliente e portão";

      if (ru.error || (du && du.error)) {
        msg.textContent = (du && du.error) || ru.error.message || "Falha ao salvar.";
        msg.className = "status-box show error";
        msg.style.display = "block";
        return;
      }
      msg.textContent = "Dados salvos. O escritório já pode ver o cliente e o portão vinculados a este chamado.";
      msg.className = "status-box show success";
      msg.style.display = "block";
    });
  }

  init();
})();
