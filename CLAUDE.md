# Come si lavora su questo repository

Regole concordate con il titolare (La Meccanica di Precisione Srl /
ChainIntegrate). Valgono per chiunque, umano o assistente, modifichi il repo.

## Flusso
- **Resoconto prima di modificare il codice**: cosa si cambia, dove, perché,
  le alternative scartate e come si verifica. Si procede dopo l'ok del
  titolare ("procedi"). Per piccole correzioni il titolare può dire
  "procedi" subito.
- **Un lavoro, una PR**, sul branch di lavoro. Il titolare la rivede, la
  unisce e porta in produzione sul VPS con `git pull` (e il reload di Nginx
  o il restart del backend quando servono: vedi `docs/OPERATIONS.md`).
- **Prova prima della PR**: test end-to-end sulle pagine reali con servizi
  simulati (`tests/e2e/`), confronto prima/dopo per i bug. Nella PR si
  scrive cosa è stato provato e cosa resta da provare dal vivo.
- **Non dire "fatto" per ciò che non è stato provato**: distinguere sempre
  provato in automatico, provato dal titolare, da provare.

## Repository pubblico
- I problemi di sicurezza **aperti** si descrivono in modo generico
  (niente modo di sfruttarli, host, IP, versioni software, percorsi di
  backup); per esteso solo quando sono risolti.
- Mai password, chiavi, token o seed nei file: si scrive solo dove si
  trovano (es. `backend/.env` sul VPS).

## Testi
- Italiano lingua principale, inglese per l'interfaccia (IT/EN) e dove
  serve ai clienti internazionali.
- Linguaggio comune, non da blockchain: "salvataggio", non "transazione";
  "file", non "IPFS"; "piano", non "tier" (audit L1).
- Documentazione da tenere allineata a ogni modifica: `README.md`,
  `docs/AUDIT.md`, `docs/OPERATIONS.md`, `frontend/how-it-works.html`.

## Tecnica
- Frontend statico senza build: niente script inline (Content-Security-Policy
  in `nginx/security-headers.conf`); ogni nuovo dominio contattato dal browser
  va aggiunto alla policy.
- Librerie da `shared-assets` (servite sotto `/shared/`) o in
  `frontend/vendor/` con SRI; niente CDN esterni.
- Il nodo IPFS è condiviso da tutte le app ChainIntegrate: ogni modifica al
  gateway va provata con tutte (`docs/OPERATIONS.md`, "Nodo IPFS").
