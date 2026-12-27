# Test end-to-end

Pagine reali del frontend aperte in Chromium (Playwright), con la
Content-Security-Policy di `nginx/security-headers.conf` applicata. Blockchain
(RPC), nodo IPFS, backend e wallet sono simulati da piccoli server locali
(porte 18150–18152): non serve rete e non si scrive nulla di reale.

| Script | Cosa verifica |
|---|---|
| `wallets.mjs` | Accesso: elenco dei wallet EIP-6963 con più estensioni installate (si apre quello scelto, mai `window.ethereum`), firma e salvataggio dal wallet scelto, scelta ricordata e ripresa al ricaricamento, "Esci", account non Universal Profile, cambio rete rifiutato con 4901, UP Wallet sul telefono via WalletConnect (client simulato), vecchia estensione su `window.lukso`, pagina admin, nessuna violazione CSP |

## Come si lancia

```bash
cd tests/e2e
npm install
CHROMIUM_PATH=/percorso/di/chrome npm run test:wallets
```

`CHROMIUM_PATH` è facoltativo dove Chromium è già nel percorso predefinito
dello script. L'output è un elenco di righe "• caso → esito"; ✅/❌ dove il
risultato è sì/no.

Questi test non sostituiscono la prova con i wallet veri (estensione UP
Wallet, app via WalletConnect, estensione Universal Profiles), che va fatta
dal vivo.
