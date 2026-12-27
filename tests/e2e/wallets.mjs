import { chromium } from "playwright-core"; import fs from "node:fs"; import path from "node:path"; import http from "node:http";
import { ethers } from "ethers"; import { webcrypto as wc } from "node:crypto";
// Test end-to-end dell'accesso (elenco dei wallet EIP-6963, WalletConnect,
// scelta ricordata, "Esci", account non UP, rete 4901, admin) sulle pagine
// reali del frontend, con la Content-Security-Policy di
// nginx/security-headers.conf applicata. RPC, IPFS, backend e wallet sono
// simulati da server locali: nessuna rete esterna. Vedi tests/e2e/README.md.
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FE = path.resolve(HERE, "../../frontend");
const ETHERS = path.join(HERE, "node_modules/ethers/dist/ethers.min.js");
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome";
const src = fs.readFileSync(FE + "/js/abi.js", "utf8");
const abi = JSON.parse(src.slice(src.indexOf("window.REGISTRY_ABI_JSON = ") + 27, src.indexOf("];", src.indexOf("window.REGISTRY_ABI_JSON = ")) + 1));
const iface = new ethers.Interface(abi);
const C = "0xFa143308D85b81Ed57547049F4A7718c3117A064", DEPLOY = 8268392;
let LATEST = DEPLOY + 60000;
const OWNER = "0x4a2605796e0d91A9667d6E30365aEEC384C48c27", EOA = "0x1111111111111111111111111111111111111111";
const T1 = ethers.keccak256(ethers.solidityPacked(["address","uint256"], [OWNER, 0]));
const CONF = fs.readFileSync(path.resolve(HERE, "../../nginx/security-headers.conf"), "utf8");
const CSP = CONF.match(/Content-Security-Policy(?:-Report-Only)? "([^"]+)"/)[1]
  .replace("https://ipfs.chainintegrate.it", "http://127.0.0.1:18151").replace("https://api.universalprofile.cloud", "http://127.0.0.1:18152");
const cspViolations = [];
const store = {}; let n = 0; const B = s => new TextEncoder().encode(s);
const put = (bytes) => { const c = "bafkrei" + "abcdefghijklmnopqrstuvwxyz"[n % 26].repeat(30) + String(n++).padStart(22, "0").replace(/\d/g, d => "abcdefghij"[d]); store[c] = bytes; return c; };
const logs = [];
const L = (name, args, block) => { const { data, topics } = iface.encodeEventLog(iface.getEvent(name), args); logs.push({ address: C, data, topics, blockNumber: "0x" + block.toString(16), blockHash: ethers.id("block" + block), transactionHash: ethers.id("tx" + logs.length), transactionIndex: "0x0", logIndex: "0x" + (logs.length % 5).toString(16), removed: false }); return logs[logs.length - 1]; };
L("RegistryMinted", [T1, OWNER, 0, "Registro prestazioni"], DEPLOY + 100);
const salt = ethers.getBytes(ethers.keccak256(ethers.concat([ethers.getBytes(T1), ethers.getBytes(C)])));
const kb = await wc.subtle.importKey("raw", B("codice di prova lungo"), "PBKDF2", false, ["deriveKey"]);
const key = await wc.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" }, kb, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
const enc = async (bytes) => { const iv = wc.getRandomValues(new Uint8Array(12)); return new Uint8Array([...iv, ...new Uint8Array(await wc.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes))]); };
const rs = () => ethers.hexlify(wc.getRandomValues(new Uint8Array(32)));
const nm0 = B(JSON.stringify({ name: "Officine Rossi Srl", salt: rs() }));
L("SupplierAdded", [T1, 0, ethers.keccak256(nm0), "ipfs://" + put(await enc(nm0)), false], DEPLOY + 1000);
const ev1 = B(JSON.stringify({ criteri: { Qualità: 9, Puntualità: 7 }, note: "Ottimo fornitore", data: "2026-08-01", salt: rs() }));
L("EvaluationAdded", [T1, 0, 1, 0, ethers.keccak256(ev1), "ipfs://" + put(await enc(ev1)), false, 0], DEPLOY + 5000);

function rpc({ method, params, id }) {
  const ok = r => ({ jsonrpc: "2.0", id, result: r });
  if (method === "eth_chainId") return ok("0x2a"); if (method === "eth_blockNumber") return ok("0x" + LATEST.toString(16));
  if (method === "eth_getCode") return ok(String(params[0]).toLowerCase() === OWNER.toLowerCase() ? "0x6080604052" : "0x");
  if (method === "eth_getBlockByHash" || method === "eth_getBlockByNumber") return ok({ number: "0x" + LATEST.toString(16), timestamp: "0x68b5a000", hash: ethers.id("b"), parentHash: ethers.ZeroHash, transactions: [], gasLimit: "0x1c9c380", gasUsed: "0x0", miner: ethers.ZeroAddress, difficulty: "0x0", extraData: "0x", nonce: "0x0000000000000000", baseFeePerGas: "0x1" });
  if (method === "eth_gasPrice" || method === "eth_maxPriorityFeePerGas") return ok("0x1");
  if (method === "eth_getLogs") { const f = params[0]; const from = parseInt(f.fromBlock, 16), to = parseInt(f.toBlock, 16);
    if (to - from > 10000) return { jsonrpc: "2.0", id, error: { code: -32602, message: "range" } };
    const match = (want, got) => want == null || (Array.isArray(want) ? want.map(x => x.toLowerCase()).includes(got.toLowerCase()) : want.toLowerCase() === got.toLowerCase());
    return ok(logs.filter(l => { const b = parseInt(l.blockNumber, 16); return b >= from && b <= to && (f.topics || []).every((t, k) => match(t, l.topics[k] || "")); })); }
  if (method === "eth_call") { const tx = iface.parseTransaction({ data: params[0].data }); const R = v => ok(iface.encodeFunctionResult(tx.name, v));
    switch (tx.name) { case "getEffectiveLimits": return R([100, 1000, true, 5, true]); case "getRegistryImage": return R(["", ethers.ZeroHash]);
      case "tokenOwnerOf": return R([OWNER]); case "supplierCount": return R([1]); case "schemaVersionsCount": return R([1]); case "getSchema": return R([["Qualità", "Puntualità"], 1, 10, 1]); case "owner": return R([OWNER]);
      case "registryCountOf": return R([1]); } }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: "mock " + method } };
}
const sent = []; const receipts = {};
function wallet({ method, params, id }) {
  const ok = r => ({ jsonrpc: "2.0", id, result: r });
  if (method === "eth_estimateGas") return ok("0x100000");
  if (method === "eth_sendTransaction") {
    const tx = params[0]; const parsed = iface.parseTransaction({ data: tx.data });
    LATEST += 1; const hash = ethers.id("sent" + sent.length + Math.random()); let evLogs = [];
    if (parsed.name === "discloseEvaluation") {
      const [tokenId, supplierId, evaluationId, uri, dh] = parsed.args;
      evLogs = [L("EvaluationDisclosed", [tokenId, supplierId, evaluationId, sent.length + 1, uri, dh], LATEST)];
      sent.push({ name: parsed.name, from: tx.from });
    }
    receipts[hash] = { transactionHash: hash, blockHash: ethers.id("block" + LATEST), blockNumber: "0x" + LATEST.toString(16), logs: evLogs.map(l => ({ ...l, transactionHash: hash })), status: "0x1", gasUsed: "0x1", cumulativeGasUsed: "0x1", from: OWNER, to: C, contractAddress: null, logsBloom: "0x" + "00".repeat(256), transactionIndex: "0x0", effectiveGasPrice: "0x1", type: "0x2" };
    receipts[hash].tx = { hash, from: OWNER, to: C, nonce: "0x1", gas: "0x100000", gasPrice: "0x1", maxFeePerGas: "0x1", maxPriorityFeePerGas: "0x1", input: tx.data, value: "0x0", chainId: "0x2a", type: "0x2", blockNumber: "0x" + LATEST.toString(16), blockHash: ethers.id("block" + LATEST), transactionIndex: "0x0", v: "0x0", r: "0x" + "11".repeat(32), s: "0x" + "22".repeat(32), accessList: [] };
    return ok(hash);
  }
  if (method === "eth_getTransactionByHash") return ok(receipts[params[0]]?.tx || null);
  if (method === "eth_getTransactionReceipt") { const r = receipts[params[0]]; if (!r) return ok(null); const { tx, ...rest } = r; return ok(rest); }
  return rpc({ method, params, id });
}
const mk = (port, h) => new Promise(r => http.createServer(h).listen(port, "127.0.0.1", r));
await mk(18150, (req, res) => { const u = new URL(req.url, "http://x");
  const json = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
  if (u.pathname === "/api/wallet" || u.pathname === "/api/rpc") { let d = ""; req.on("data", c => d += c); req.on("end", () => json((u.pathname === "/api/wallet" ? wallet : rpc)(JSON.parse(d)))); return; }
  if (u.pathname === "/api/auth/challenge") return json({ message: "sign me", challengeToken: "tok" });
  if (u.pathname === "/api/auth/verify") return json({ token: "jwt" });
  if (u.pathname === "/api/ipfs/upload") { const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", () => { const body = Buffer.concat(chunks); const bnd = req.headers["content-type"].split("boundary=")[1]; const start = body.indexOf("\r\n\r\n") + 4; const end = body.lastIndexOf("\r\n--" + bnd); json({ cid: put(new Uint8Array(body.subarray(start, end))) }); }); return; }
  let f = u.pathname === "/shared/ethers/6.13.4/ethers.min.js" ? ETHERS : path.join(FE, u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  if (f.endsWith(".html")) res.setHeader("content-security-policy", CSP);
  let body = fs.readFileSync(f);
  if (f.includes("/frontend/js/")) body = Buffer.from(body.toString().replace('"https://ipfs.chainintegrate.it"', '"http://127.0.0.1:18151"').replace('"https://api.universalprofile.cloud"', '"http://127.0.0.1:18152"'));
  res.setHeader("content-type", f.endsWith(".js") ? "text/javascript" : f.endsWith(".css") ? "text/css" : "text/html"); res.end(body); });
await mk(18151, (req, res) => { const c = req.url.split("/").pop(); res.setHeader("access-control-allow-origin", "*"); if (!store[c]) { res.statusCode = 404; return res.end(); } res.end(Buffer.from(store[c])); });
await mk(18152, (req, res) => { res.setHeader("access-control-allow-origin", "*"); res.statusCode = 404; res.end(); });

const b = await chromium.launch({ executablePath: CHROMIUM });
const out = []; const R = (k, v) => out.push([k, v]);
const cspHook = () => { window.addEventListener("securitypolicyviolation", e => console.log("CSPVIOLATION " + e.violatedDirective + " " + e.blockedURI)); };
// Wallet simulati: si annunciano con EIP-6963 (salvo legacy), ognuno con il suo account.
const injectWallets = (cfg) => {
  window.__calls = {};
  const icon = "data:image/svg+xml;base64," + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#1D5C9E"/></svg>');
  const make = (w) => {
    const key = "authz:" + w.rdns;
    const authorized = () => localStorage.getItem(key) === "1" || w.preAuthorized;
    window.__calls[w.rdns] = [];
    return { on() {}, removeListener() {}, request: async ({ method, params }) => {
      window.__calls[w.rdns].push(method);
      if (method === "eth_accounts") return authorized() ? [w.account] : [];
      if (method === "eth_requestAccounts") { localStorage.setItem(key, "1"); return [w.account]; }
      if (method === "eth_chainId") return w.chainId || "0x2a";
      if (method === "wallet_switchEthereumChain") throw Object.assign(new Error("Unsupported chain"), { code: 4901 });
      if (method === "personal_sign") return "0x" + "ab".repeat(65);
      const r = await fetch("/api/wallet", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then(x => x.json());
      if (r.error) throw new Error(r.error.message); return r.result; } };
  };
  const announced = [];
  for (const w of cfg.wallets) {
    const p = make(w);
    if (w.windowLukso) window.lukso = p;
    if (w.windowEthereum) window.ethereum = p;
    if (!w.legacy) announced.push({ info: { name: w.name, rdns: w.rdns, uuid: w.rdns + "-uuid", icon }, provider: p });
  }
  const announce = () => announced.forEach(d => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ ...d }) })));
  window.addEventListener("eip6963:requestProvider", announce);
  announce();
};
const fakeWC = (owner) => {
  window.__wc = { requests: [] };
  const st = (k, v) => v === undefined ? JSON.parse(localStorage.getItem("fakewc:" + k) || "null") : localStorage.setItem("fakewc:" + k, JSON.stringify(v));
  const client = {
    session: { get(topic) { const s = st(topic); if (!s) throw new Error("no session"); return s; } },
    on() {},
    async connect() { return { uri: "wc:abc123@2?relay-protocol=irn&symKey=xyz", approval: () => new Promise((res) => {
      window.__wcApprove = () => { const s = { topic: "t1", expiry: Math.floor(Date.now() / 1000) + 86400, namespaces: { eip155: { accounts: ["eip155:42:" + owner.toLowerCase()] } } }; st("t1", s); res(s); }; }) }; },
    async request({ request }) { window.__wc.requests.push(request.method); if (request.method === "personal_sign") return "0x" + "ab".repeat(65);
      const r = await fetch("/api/wallet", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: request.method, params: request.params }) }).then(x => x.json()); return r.result; },
    async disconnect({ topic }) { localStorage.removeItem("fakewc:" + topic); },
    core: { pairing: { disconnect: async () => {} } },
  };
  window.SignClientBundle = { getSdkError: (k) => ({ message: k }), Core: class { constructor() { this.eventClient = {}; } }, SignClient: { init: async () => client } };
};
async function newCtx(cfg) {
  const ctx = await b.newContext({ locale: "it-IT" });
  await ctx.addInitScript(cspHook);
  if (cfg) await ctx.addInitScript(injectWallets, cfg);
  await ctx.addInitScript(fakeWC, OWNER);
  await ctx.route("https://rpc.mainnet.lukso.network/**", (route) => route.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(wallet(JSON.parse(route.request().postData()))) }));
  return ctx;
}
const watch = (p, tag) => { p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("dialog", d => { p.lastDialog = d.message(); d.dismiss(); }); p.on("console", m => { if (/CSPVIOLATION|Content Security Policy/.test(m.text())) cspViolations.push(tag + ": " + m.text()); }); };
const UPW = { rdns: "it.chainintegrate.upwallet", name: "UP Wallet", account: OWNER };
const LUKSO = { rdns: "io.universaleverything.universalprofiles", name: "Universal Profiles", account: OWNER, windowLukso: true };
const MM = { rdns: "io.metamask", name: "MetaMask", account: EOA, windowEthereum: true };
const ALL = { wallets: [MM, LUKSO, UPW] };
const pickerItems = (p) => p.$$eval(".wp-item", els => els.map(e => `${e.dataset.wallet}${e.querySelector("img") ? "🖼" : ""}`).join(" | "));
const stateOf = async (p) => `"${await p.textContent("#btn-connect")}" | Esci ${await p.isVisible("#btn-logout")} | scelta ${await p.evaluate(() => localStorage.getItem("str.wallet"))}`;

// A. tre wallet + window.ethereum di MetaMask: si apre quello scelto
let ctx = await newCtx(ALL); let p = await ctx.newPage(); watch(p, "A");
await p.goto(`http://localhost:18150/index.html?tokenId=${T1}`); await p.waitForTimeout(1500);
R("A. avvio senza scelta", `${await stateOf(p)} | elenco aperto da solo ${await p.locator(".wp-modal").count() ? "SI ❌" : "no ✅"}`);
await p.click("#btn-connect"); await p.waitForSelector(".wp-modal");
R("A. elenco", `${await pickerItems(p)} | suggerimento UP Wallet ${await p.locator(".wp-hint").count() ? "visibile" : "assente"}`);
await p.click('.wp-item[data-wallet="it.chainintegrate.upwallet"]');
await p.waitForSelector("#gate-pin-input", { timeout: 60000 });
R("A. dopo la scelta di UP Wallet", await stateOf(p));
await p.fill("#gate-pin-input", "codice di prova lungo"); await p.click("#gate-unlock-btn");
await p.waitForFunction(() => document.querySelector("#eval-detail-0-1")?.innerText.includes("Ottimo"), null, { timeout: 120000 });
await p.locator("#eval-detail-0-1 button", { hasText: "Condividi in modo riservato" }).click();
await p.waitForSelector("#disclosure-modal.open"); await p.click("#disclosure-confirm");
await p.waitForFunction(() => document.querySelector("#disclosure-result")?.style.display === "block", null, { timeout: 60000 }).catch(() => {});
R("A. salvataggio", `"${await p.textContent("#disclosure-status")}" | tx: ${JSON.stringify(sent)}`);
const calls = await p.evaluate(() => window.__calls);
R("A. chiamate per wallet", Object.entries(calls).map(([k, v]) => `${k.split(".").pop()}: ${[...new Set(v)].join(",") || "nessuna"}`).join(" || "));
await p.click("#disclosure-cancel");
// B. ricaricamento
await p.reload(); await p.waitForSelector("#gate-pin-input", { timeout: 60000 }).catch(() => {});
R("B. ricaricamento", `${await stateOf(p)} | elenco ${await p.locator(".wp-modal").count() ? "SI ❌" : "no ✅"}`);
// C. Esci
await p.click("#btn-logout"); await p.waitForTimeout(2500);
R("C. dopo Esci", `${await stateOf(p)} | ${(await p.innerText("#app-root")).replace(/\s+/g, " ").slice(0, 70)}`);
// E. MetaMask (account normale)
await p.click("#btn-connect"); await p.waitForSelector(".wp-modal"); await p.click('.wp-item[data-wallet="io.metamask"]'); await p.waitForTimeout(2500);
R("E. MetaMask", `${(await p.innerText("#app-root")).replace(/\s+/g, " ").slice(0, 200)}`);
await p.click("#btn-other-wallet"); await p.waitForTimeout(800);
R("E. 'Scegli un altro wallet'", `elenco aperto ${await p.locator(".wp-modal").count() > 0} | scelta ${await p.evaluate(() => localStorage.getItem("str.wallet"))}`);
await p.click(".wp-btns button"); 
R("errori JS A–E", p.errs.length ? p.errs.join(" | ") : "nessuno");
await ctx.close();
// D. vecchia estensione LUKSO (solo window.lukso, già autorizzata, nessuna scelta salvata)
ctx = await newCtx({ wallets: [{ ...LUKSO, legacy: true, preAuthorized: true }] }); p = await ctx.newPage(); watch(p, "D");
await p.goto(`http://localhost:18150/index.html?tokenId=${T1}`); await p.waitForSelector("#gate-pin-input", { timeout: 60000 }).catch(() => {});
R("D. solo window.lukso già autorizzata", await stateOf(p));
await p.click("#btn-logout"); await p.waitForTimeout(2500); await p.click("#btn-connect"); await p.waitForSelector(".wp-modal");
R("D. elenco", `${await p.$$eval(".wp-item", els => els.map(e => e.innerText.replace(/\s+/g, " ")).join(" | "))} | suggerimento: ${await p.locator(".wp-hint").count() ? (await p.textContent(".wp-hint")).slice(0, 60) + "…" : "assente"}`);
await ctx.close();
// F. rete sbagliata, 4901
ctx = await newCtx({ wallets: [{ ...UPW, chainId: "0x1" }] }); p = await ctx.newPage(); watch(p, "F");
await p.goto("http://localhost:18150/index.html"); await p.waitForTimeout(1200);
await p.click("#btn-connect"); await p.waitForSelector(".wp-modal"); await p.click('.wp-item[data-wallet="it.chainintegrate.upwallet"]');
await p.waitForSelector("#btn-switch-network", { timeout: 20000 }); await p.click("#btn-switch-network"); await p.waitForTimeout(500);
R("F. rete sbagliata", `${(await p.innerText("#app-root")).replace(/\s+/g, " ").slice(0, 260)}`);
await ctx.close();
// G. WalletConnect dall'elenco
ctx = await newCtx({ wallets: [UPW] }); p = await ctx.newPage(); watch(p, "G");
await p.goto(`http://localhost:18150/index.html?tokenId=${T1}`); await p.waitForTimeout(1200);
await p.click("#btn-connect"); await p.waitForSelector(".wp-modal"); await p.click('.wp-item[data-wallet="walletconnect"]');
await p.waitForFunction(() => typeof window.__wcApprove === "function"); await p.evaluate(() => window.__wcApprove());
await p.waitForSelector("#gate-pin-input", { timeout: 60000 }).catch(() => {});
R("G. WalletConnect", await stateOf(p));
await p.reload(); await p.waitForSelector("#gate-pin-input", { timeout: 60000 }).catch(() => {});
R("G. ricaricamento", `${await stateOf(p)} | estensione UP Wallet usata ${(await p.evaluate(() => window.__calls["it.chainintegrate.upwallet"].length)) > 0 ? "SI ❌" : "no ✅"}`);
await p.click("#btn-logout"); await p.waitForTimeout(2500);
R("G. Esci", `${await stateOf(p)} | sessione ${await p.evaluate(() => localStorage.getItem("fakewc:t1")) ? "aperta ❌" : "chiusa ✅"}`);
R("errori JS D–G", p.errs.length ? p.errs.join(" | ") : "nessuno");
await ctx.close();
// I. admin
ctx = await newCtx(ALL); p = await ctx.newPage(); watch(p, "admin");
await p.goto("http://localhost:18150/admin.html"); await p.waitForTimeout(1200);
await p.click("#btn-connect"); await p.waitForSelector(".wp-modal");
R("I. admin: elenco", `"${await p.textContent(".wp-modal h2")}" | ${await pickerItems(p)}`);
await p.click('.wp-item[data-wallet="it.chainintegrate.upwallet"]'); await p.waitForTimeout(3000);
R("I. admin: collegato", `"${await p.textContent("#btn-connect")}" | ${(await p.innerText("#app-root")).replace(/\s+/g, " ").slice(0, 80)}`);
await p.reload(); await p.waitForTimeout(3000);
R("I. admin: ricaricamento", `"${await p.textContent("#btn-connect")}" | Disconnect ${await p.isVisible("#btn-logout")}`);
await p.click("#btn-logout"); await p.waitForTimeout(2000);
R("I. admin: Disconnect", `"${await p.textContent("#btn-connect")}" | scelta ${await p.evaluate(() => localStorage.getItem("str.wallet"))}`);
R("errori JS admin", p.errs.length ? p.errs.join(" | ") : "nessuno");
await ctx.close();
R("violazioni CSP", cspViolations.length ? [...new Set(cspViolations)].join(" || ") : "nessuna ✅");
for (const [k, v] of out) console.log("•", k.padEnd(30), "→", v);
await b.close(); process.exit(0);
