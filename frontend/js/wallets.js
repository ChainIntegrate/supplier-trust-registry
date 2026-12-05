/**
 * Scelta del wallet per l'accesso (pagina utente e admin).
 *
 * - Wallet del browser: si leggono quelli che si annunciano con EIP-6963
 *   (nome, icona, rdns, provider). Si usa SOLO il provider di quello scelto:
 *   mai window.ethereum né "il primo annunciato", che con più estensioni
 *   installate aprirebbero il wallet sbagliato.
 *   L'estensione UP Wallet (dalla 0.2.x) si annuncia solo così, e solo ai
 *   siti collegati dal suo pannello "Siti collegati".
 * - Versioni vecchie dell'estensione LUKSO che non si annunciano: voce
 *   "Universal Profile (estensione)" su window.lukso.
 * - Ultima voce fissa: UP Wallet sul telefono, tramite WalletConnect
 *   (js/walletconnect.js).
 *
 * La scelta resta in questo browser (localStorage) e all'avvio si riapre lo
 * stesso wallet, entrando senza chiedere nulla se ha già autorizzato il
 * sito. "Esci" la dimentica: nessun wallet si riapre finché non se ne
 * sceglie di nuovo uno.
 */
import { connectUpWallet, resumeUpWallet, hasUpWalletSession } from "./walletconnect.js";

export const WALLETCONNECT_ID = "walletconnect";
const UP_WALLET_RDNS = "it.chainintegrate.upwallet";
const LEGACY_LUKSO_ID = "window.lukso";
const CHOICE_KEY = "str.wallet";
const SIGNED_OUT = "none"; // "Esci": nessun wallet si riapre da solo

const TEXTS = {
  it: {
    title: "Scegli il wallet",
    intro: "Accedi con la Universal Profile della tua azienda.",
    walletConnect: "UP Wallet sul telefono",
    walletConnectSub: "app UP Wallet, tramite WalletConnect",
    legacyLukso: "Universal Profile (estensione)",
    noUpWallet: "Non vedi UP Wallet? Collega questo sito dal pannello \"Siti collegati\" dell'estensione UP Wallet, poi ricarica la pagina.",
    cancel: "Annulla",
  },
  en: {
    title: "Choose your wallet",
    intro: "Sign in with your company's Universal Profile.",
    walletConnect: "UP Wallet on your phone",
    walletConnectSub: "UP Wallet app, via WalletConnect",
    legacyLukso: "Universal Profile (extension)",
    noUpWallet: "Don't see UP Wallet? Connect this site from the \"Connected sites\" panel of the UP Wallet extension, then reload the page.",
    cancel: "Cancel",
  },
};

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage non disponibile */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* storage non disponibile */ } },
};

// ---- EIP-6963: si ascolta da subito, così non si perde nessun annuncio --------
const announced = new Map(); // rdns (o uuid) -> { info, provider }
window.addEventListener("eip6963:announceProvider", (e) => {
  const d = e?.detail;
  if (!d || !d.provider || typeof d.provider.request !== "function" || !d.info) return;
  const id = String(d.info.rdns || d.info.uuid || "");
  if (id) announced.set(id, { info: d.info, provider: d.provider });
});
const requestAnnouncements = () => window.dispatchEvent(new Event("eip6963:requestProvider"));
requestAnnouncements();

/**
 * Wallet del browser trovati, in ordine: UP Wallet, Universal Profile, altri.
 * Attende un attimo: alcune estensioni rispondono con qualche ms di ritardo.
 */
export async function discoverWallets(waitMs = 400) {
  requestAnnouncements();
  await new Promise((r) => setTimeout(r, waitMs));
  const list = [...announced.entries()].map(([id, { info, provider }]) => ({
    id,
    name: String(info.name || id).slice(0, 60),
    // Per EIP-6963 l'icona è un'immagine data:. Si accetta solo quella.
    icon: typeof info.icon === "string" && /^data:image\//.test(info.icon) ? info.icon : null,
    provider,
  }));
  if (window.lukso && !list.some((w) => w.provider === window.lukso)) {
    list.push({ id: LEGACY_LUKSO_ID, name: null, icon: null, provider: window.lukso });
  }
  const rank = (w) => (w.id === UP_WALLET_RDNS ? 0 : /universal\s*profile/i.test(w.name || "") || w.id === LEGACY_LUKSO_ID ? 1 : 2);
  return list.sort((a, b) => rank(a) - rank(b));
}

export const rememberWallet = (id) => store.set(CHOICE_KEY, id);
// Non si cancella la scelta: senza scelta salvata vale il comportamento di
// prima (estensione LUKSO gia' autorizzata = accesso automatico), e dopo
// "Esci" si rientrerebbe da soli.
export const forgetWallet = () => store.set(CHOICE_KEY, SIGNED_OUT);

async function silentAccounts(provider) {
  try {
    const accs = await Promise.race([
      provider.request({ method: "eth_accounts" }),
      new Promise((r) => setTimeout(() => r([]), 3000)),
    ]);
    return Array.isArray(accs) ? accs : [];
  } catch {
    return [];
  }
}

/**
 * All'avvio: riapre il wallet scelto l'ultima volta, se ha già autorizzato
 * il sito (nessuna finestra). Senza una scelta salvata vale il comportamento
 * precedente: sessione WalletConnect aperta, oppure estensione LUKSO già
 * autorizzata.
 * @returns {Promise<{id: string, provider: object}|null>}
 */
export async function restoreWallet({ projectId, lang }) {
  const chosen = store.get(CHOICE_KEY);
  if (chosen === SIGNED_OUT) return null;
  if (chosen === WALLETCONNECT_ID || (!chosen && hasUpWalletSession())) {
    if (!projectId) return null;
    const provider = await resumeUpWallet({ projectId, lang }).catch(() => null);
    return provider ? { id: WALLETCONNECT_ID, provider } : null;
  }
  const wallets = await discoverWallets();
  const w = chosen ? wallets.find((x) => x.id === chosen) : wallets.find((x) => x.provider === window.lukso);
  if (!w) return null;
  return (await silentAccounts(w.provider)).length > 0 ? { id: w.id, provider: w.provider } : null;
}

// ---- finestra di scelta --------------------------------------------------------
const CSS = `
.wp-back{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:1000;padding:16px}
.wp-modal{background:#fff;color:#16232E;border-radius:8px;max-width:400px;width:100%;max-height:90vh;overflow:auto;padding:18px 20px;box-shadow:0 8px 30px rgba(0,0,0,.25);font-size:14px;font-family:inherit}
.wp-modal h2{margin:0 0 6px;font-size:18px}
.wp-intro{color:#52657A;margin-bottom:12px}
.wp-item{display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;margin:6px 0;border:1px solid #C9DDF0;border-radius:6px;background:#fff;color:#16232E;cursor:pointer;font-family:inherit;font-size:15px;font-weight:600;text-align:left}
.wp-item:hover{background:#E8F1FA;border-color:#1D5C9E}
.wp-item img,.wp-ph{width:28px;height:28px;border-radius:6px;flex:none}
.wp-ph{background:#E8F1FA;display:flex;align-items:center;justify-content:center;font-size:16px}
.wp-sub{display:block;font-weight:400;font-size:12px;color:#52657A}
.wp-hint{color:#52657A;font-size:12px;margin-top:10px}
.wp-btns{display:flex;justify-content:flex-end;margin-top:12px}
.wp-btns button{padding:7px 12px;border-radius:6px;border:1px solid #C9DDF0;background:#fff;color:#16232E;cursor:pointer;font-family:inherit;font-weight:600}
`;
function addCss() {
  if (document.getElementById("wpCss")) return;
  const st = document.createElement("style");
  st.id = "wpCss";
  st.textContent = CSS;
  document.head.appendChild(st);
}

function item(name, sub, icon, placeholder) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "wp-item";
  if (icon) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = icon;
    b.appendChild(img);
  } else {
    const ph = document.createElement("span");
    ph.className = "wp-ph";
    ph.textContent = placeholder;
    b.appendChild(ph);
  }
  const label = document.createElement("span");
  label.textContent = name;
  if (sub) {
    const s = document.createElement("span");
    s.className = "wp-sub";
    s.textContent = sub;
    label.appendChild(s);
  }
  b.appendChild(label);
  return b;
}

/**
 * Mostra l'elenco dei wallet e collega quello scelto.
 * @returns {Promise<{id: string, provider: object}|null>} null se l'utente annulla
 * (per WalletConnect, anche se annulla l'abbinamento). Un errore di
 * WalletConnect viene rilanciato.
 */
export async function pickWallet({ projectId, lang }) {
  const tt = (k) => (TEXTS[lang()] || TEXTS.it)[k];
  const wallets = await discoverWallets();
  addCss();
  const back = document.createElement("div");
  back.className = "wp-back";
  const modal = document.createElement("div");
  modal.className = "wp-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  const h = document.createElement("h2");
  h.textContent = tt("title");
  const intro = document.createElement("div");
  intro.className = "wp-intro";
  intro.textContent = tt("intro");
  modal.append(h, intro);

  return new Promise((resolve, reject) => {
    const close = (v) => { back.remove(); resolve(v); };
    for (const w of wallets) {
      const b = item(w.name || tt("legacyLukso"), null, w.icon, "🔑");
      b.dataset.wallet = w.id;
      b.addEventListener("click", () => close({ id: w.id, provider: w.provider }));
      modal.appendChild(b);
    }
    if (projectId) {
      const b = item(tt("walletConnect"), tt("walletConnectSub"), null, "📱");
      b.dataset.wallet = WALLETCONNECT_ID;
      b.addEventListener("click", async () => {
        back.remove();
        try {
          const provider = await connectUpWallet({ projectId, lang });
          resolve(provider ? { id: WALLETCONNECT_ID, provider } : null);
        } catch (e) {
          reject(e);
        }
      });
      modal.appendChild(b);
    }
    if (!wallets.some((w) => w.id === UP_WALLET_RDNS)) {
      const hint = document.createElement("div");
      hint.className = "wp-hint";
      hint.textContent = tt("noUpWallet");
      modal.appendChild(hint);
    }
    const btns = document.createElement("div");
    btns.className = "wp-btns";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = tt("cancel");
    cancel.addEventListener("click", () => close(null));
    btns.appendChild(cancel);
    modal.appendChild(btns);
    back.appendChild(modal);
    back.addEventListener("click", (e) => { if (e.target === back) close(null); });
    document.body.appendChild(back);
  });
}

/**
 * L'account è una Universal Profile (un contratto)? Un account normale
 * (MetaMask, Rabby…) non può accedere: la firma di accesso si verifica con
 * isValidSignature sulla UP e la Membership è legata alla UP.
 * In caso di errore di lettura non si blocca (true).
 */
export async function isContractAccount(ethersProvider, address) {
  try {
    const code = await ethersProvider.getCode(address);
    return typeof code === "string" && code !== "0x" && code !== "0x0";
  } catch {
    return true;
  }
}

/** Il wallet ha rifiutato il cambio di rete perché la rete si sceglie nel wallet (EIP-1193 4901). */
export function isUnsupportedChainError(e) {
  const codes = [e?.code, e?.error?.code, e?.info?.error?.code, e?.data?.originalError?.code];
  return codes.includes(4901);
}
