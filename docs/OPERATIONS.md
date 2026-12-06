# Operatività — Supplier Trust Registry

Guida operativa per chi gestisce l'installazione in produzione: VPS del
sito, nodo IPFS, manutenzione periodica. Panoramica dell'architettura nel
[README](../README.md#architettura).

## VPS del sito

| Componente | Dettaglio |
|---|---|
| Frontend | file statici in `/var/www/supplier-trust-registry/frontend` |
| Backend | Express, PM2 `supplier-trust-registry-backend`, porta 3011, solo `127.0.0.1` |
| Librerie e font | repo [`shared-assets`](https://github.com/ChainIntegrate/shared-assets) in `/var/www/shared-assets`, servito sotto `/shared/` |
| Dominio | `supplier-trust-registry.chainintegrate.it`, certificato Let's Encrypt (Certbot) |

### Nginx (blocco `server` HTTPS del sito)

```nginx
root /var/www/supplier-trust-registry/frontend;
index index.html;

location /api/ {
    client_max_body_size 11M;          # il backend accetta file fino a 10 MB
    proxy_pass http://127.0.0.1:3011;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}

# Intestazioni di sicurezza (Content-Security-Policy ecc., audit S6)
include /var/www/supplier-trust-registry/nginx/security-headers.conf;

# Librerie e font condivisi (repo ChainIntegrate/shared-assets)
include /var/www/shared-assets/nginx/shared-assets.conf;

# Codice delle pagine: il browser ricontrolla a ogni caricamento se e'
# cambiato (risposta vuota 304 se non lo e'), cosi' dopo un git pull non
# resta mai un file .js vecchio accanto a un HTML nuovo.
location ^~ /js/ {
    include /var/www/supplier-trust-registry/nginx/security-headers.conf;
    add_header Cache-Control "no-cache";
}

location / {
    include /var/www/supplier-trust-registry/nginx/security-headers.conf;
    add_header Cache-Control "no-cache";
    try_files $uri $uri/ /index.html;
}
```

Le `include` di `security-headers.conf` dentro le `location` servono:
Nginx non eredita gli `add_header` del blocco `server` in una `location`
che ne definisce di propri (qui `Cache-Control`).

Verifica delle intestazioni:
```bash
curl -sI https://supplier-trust-registry.chainintegrate.it/ | grep -iE "content-security|cache-control|nosniff|referrer"
curl -sI https://supplier-trust-registry.chainintegrate.it/js/app.js | grep -iE "content-security|cache-control"
# attesi: la riga Content-Security-Policy(-Report-Only), Cache-Control: no-cache,
# X-Content-Type-Options: nosniff, Referrer-Policy
```

**Content-Security-Policy.** È applicata: il browser blocca ciò che non
rispetta la policy e lo scrive nella console (F12). Per provare una
modifica senza rischi si può rinominare temporaneamente l'intestazione in
`Content-Security-Policy-Report-Only` (segnala senza bloccare), poi
`git pull` e reload di Nginx.

Se in futuro il sito deve collegarsi a un nuovo dominio (un altro gateway,
un servizio esterno), va aggiunto a `connect-src` nel file, altrimenti il
browser blocca la richiesta.

**Accesso con UP Wallet (WalletConnect).** La policy ammette il relay di
WalletConnect (`wss://relay.walletconnect.org` e `.com`), l'RPC pubblico di
LUKSO (`https://rpc.mainnet.lukso.network`, per stime e ricevute dei
salvataggi firmati con UP Wallet) e il servizio Verify
(`https://verify.walletconnect.org` e `.com`, anche in `frame-src`: senza,
UP Wallet mostra il dominio come UNKNOWN). Il project ID di Reown è in
`frontend/js/app.js` e `frontend/js/admin.js` (`WALLETCONNECT_PROJECT_ID`,
vuoto = voce nascosta); nel pannello di Reown il dominio
`supplier-trust-registry.chainintegrate.it` deve essere tra quelli ammessi.

**Elenco dei wallet (EIP-6963).** `img-src` ammette `data:` per le icone
che i wallet del browser inviano con il loro annuncio. I wallet del browser
non richiedono altre voci nella policy: parlano con la rete dall'estensione,
non dalla pagina.

Dopo ogni modifica: `sudo nginx -t && sudo systemctl reload nginx` (il solo
`nginx -t` verifica la sintassi ma non applica nulla).

Verifica di `/shared/`:
```bash
curl -I https://supplier-trust-registry.chainintegrate.it/shared/ethers/6.13.4/ethers.min.js
# atteso: 200, Content-Type: application/javascript, Cache-Control: ... immutable
```

### Backend (`backend/.env`)

| Variabile | Uso |
|---|---|
| `PORT` | 3011 |
| `FRONTEND_URL` | dominio del sito (CORS e dominio delle challenge di accesso) |
| `LUKSO_RPC_URL` | nodo RPC LUKSO mainnet con token: resta solo nel backend |
| `REGISTRY_CONTRACT_ADDRESS` | contratto V3 mainnet |
| `IPFS_API_URL` | API di scrittura del nodo IPFS, es. `http://<ip-nodo>:5001` |
| `JWT_SECRET` | 64 byte hex: firma sessioni e challenge |
| `MAX_UPLOAD_BYTES` / `FREE_UPLOAD_BYTES` | 10 MB / 300 KB (oltre la soglia serve Gold o Silver+) |
| `RPC_EXTRA_ALLOWED_ADDRESSES` | facoltativo, vuoto: contratti extra leggibili dal proxy `/api/rpc` |

Se manca una variabile obbligatoria il backend si ferma all'avvio con un
messaggio esplicito nei log PM2.

### Aggiornamento

```bash
cd /var/www/supplier-trust-registry && git pull
pm2 restart supplier-trust-registry-backend   # solo se cambia backend/
```
Poi ricaricare le pagine con Ctrl+Shift+R.

## Nodo IPFS

| Funzione | Accesso |
|---|---|
| Lettura | gateway pubblico `https://ipfs.chainintegrate.it`, serve **solo** i file pinnati dal nodo |
| Scrittura | API Kubo porta 5001, raggiungibile solo dall'IP del VPS (firewall) |

Il frontend legge dal gateway del nodo; solo per i file che il nodo non ha
ripiega sul gateway LUKSO `https://api.universalprofile.cloud`, accettando i
contenuti pubblici solo se corrispondono all'hash on-chain.

**Nodo condiviso.** Lo stesso nodo serve tutte le app ChainIntegrate
(Supplier, Traceability, MyCarBook, membership, Cross_Chain,
MatchPredictor). Ogni modifica al gateway va provata prima con tutte, in
Report-Only dove possibile. Questa sezione è il riferimento unico per il
nodo: gli altri repo rimandano qui.

### Stato (verificato il 16/11/2026)

| Punto | Stato |
|---|---|
| API Kubo | non raggiungibile da internet, solo dal VPS delle app (firewall); verificato anche dopo un riavvio |
| Gateway | serve solo i file pinnati (`Gateway.NoFetch=true`) |
| Limite di richieste | attivo (vedi sotto) |
| Intestazioni di sicurezza | `X-Content-Type-Options: nosniff`, Content-Security-Policy restrittiva, `Referrer-Policy: no-referrer`, ciascuna una volta sola |
| Pagine HTML/XHTML/SVG | servite come download (`Content-Disposition: attachment`), mai visualizzate sul dominio; immagini e PDF invariati (PDF visualizzati nel browser) |
| Server Nginx | nessuna pagina di default per host sconosciuti o accesso diretto all'IP; versione nascosta |
| Certificati TLS | rinnovo automatico verificato (`certbot renew --dry-run`) |
| Garbage collection | attiva, con limite di spazio configurato |
| Protezione accessi | firewall attivo; fail2ban su SSH e sulle aree protette da password |
| Pin | controllo giornaliero dei file di MyCarBook, con ripin automatico dei mancanti |
| Monitoraggio | controllo orario dello stato del nodo, con avviso via mail |
| Riavvio | provato: servizi, gateway, pin e firewall tornano attivi da soli |

Risolto il 16/11/2026 (audit generali del 4/11 e audit MyCarBook):
- intestazioni di sicurezza sul gateway; HTML, XHTML e SVG serviti come
  download. Un SVG usato in `<img>` da un'app funziona come prima, uno
  aperto direttamente dal gateway si scarica;
- pagina di default di Nginx eliminata e versione nascosta;
- verificati `limit_req` attivo, rinnovo TLS e ripartenza dopo un riavvio.

Le intestazioni del gateway si verificano così (attese una volta sola
ciascuna; su un'immagine o un PDF nessun `content-disposition`):
```bash
curl -sI https://ipfs.chainintegrate.it/ipfs/<CID di un'immagine pinnata> | grep -iE "content-security|nosniff|referrer|content-disposition"
```
Regola Nginx da ricordare: un `add_header` dentro una `location` annulla
quelli del blocco `server`.

### Limite di richieste del gateway (Nginx del nodo)

In `/etc/nginx/nginx.conf`:
```nginx
limit_req_zone $binary_remote_addr zone=ipfs_gateway:10m rate=10r/s;
```
In `/etc/nginx/sites-available/ipfs-gateway`:
```nginx
limit_req zone=ipfs_gateway burst=100 nodelay;
limit_req_status 429;
```
Il limite medio (10 r/s) frena i bot; la riserva (100) permette a una
pagina di caricare decine di file di colpo. Frontend e pannello admin, su
429/503, aspettano e riprovano prima di ripiegare su LUKSO.

### Ripinnare file sul nodo

1. Pannello admin → "Files to re-pin on the IPFS node" → **Scan** (per gli
   allegati di valutazioni private: codice segreto del registro → **Include**).
2. **Copy commands** e incollarli sul nodo in `~/repin.sh`.
3. Sul nodo (utente `ubuntu`, demone IPFS eseguito come `ipfs`), dentro tmux:
   ```bash
   tmux new -s repin            # oppure: tmux attach -t repin
   sudo -u ipfs -H ipfs id | head -3          # verifica accesso al repo
   sudo -u ipfs -H bash < ~/repin.sh
   ```
4. Verifica e pulizia:
   ```bash
   grep -o 'baf[a-z0-9]*' ~/repin.sh | sort -u | while read c; do
     sudo -u ipfs -H ipfs pin ls --type=recursive "$c" >/dev/null 2>&1 && echo "OK $c" || echo "MANCA $c"
   done
   rm ~/repin.sh
   ```
5. Nuovo **Scan** nel pannello: atteso "0 to re-pin". Per ogni file ancora
   segnalato, "Details" mostra la risposta del nodo (HTTP, timeout, rete).

### Punti aperti del nodo

| N. | Punto | Priorità |
|---|---|---|
| IPFS-1 | Datastore molto più grande dei file pinnati, contenuto non ancora spiegato | Media |
| IPFS-2 | Il nodo annuncia alla rete anche ciò che non è pinnato | Bassa |
| IPFS-3 | Aggiornamento di Kubo da pianificare | Da pianificare |
| IPFS-4 | Collegamento VPS delle app → API del nodo senza cifratura di trasporto (audit S3 parte 2) | Bassa, rischio accettato |
| IPFS-5 | Nessun backup dei file fuori dal server | Media, rimandato per scelta |
| IPFS-6 | Residui del gateway | Bassa, opzionale |

**IPFS-1 — Datastore.** Il datastore occupa alcuni GB mentre i file pinnati
pesano pochi MB, e cresce di qualche MB l'ora. Ipotesi da verificare:
record della DHT di altri peer. Il garbage collection non libera il
datastore, quindi il repo si avvicina al limite di spazio. Prima si misura,
ripetendo dopo 24 ore:
```bash
date
sudo du -sb /home/ipfs/.ipfs/datastore /home/ipfs/.ipfs/blocks
sudo -u ipfs IPFS_PATH=/home/ipfs/.ipfs ipfs config Routing.Type
sudo -u ipfs IPFS_PATH=/home/ipfs/.ipfs ipfs repo stat
```
Possibile correzione, solo dopo la misura: `Routing.Type dhtclient`, poi
verificare che i file restino raggiungibili da gateway esterni.

**IPFS-2 — Annunci alla rete.** Strategia `pinned`
(`Reprovider.Strategy` o `Provide.Strategy`, secondo la versione di Kubo:
verificare con `ipfs config`), poi riavvio di Kubo. Meno traffico e
carico. Da decidere insieme a IPFS-1. In alcune versioni di Kubo, con
`pinned`, `ipfs pin ls` poteva bloccarsi a lungo: il controllo giornaliero
dei pin lo usa, quindi misurare
`time ipfs pin ls --type=recursive | wc -l` prima e dopo (ripristino:
strategia `all`).

**IPFS-3 — Aggiornamento di Kubo.** Senza backup (IPFS-5) si procede con il
rischio noto. Dopo l'aggiornamento: gateway, upload e pin provati con tutte
le app, e test di riavvio.

**IPFS-4 — Cifratura del collegamento all'API.** Protezione oggi a livello
di rete (firewall). Oggi passano solo file destinati a essere pubblici o
già cifrati nel browser (valutazioni private di Supplier, documenti
riservati di Traceability). Correzione: tunnel WireGuard, oppure TLS con
le autorizzazioni dell'API di Kubo; il backend di MyCarBook supporta già
un'autenticazione verso l'API, da aggiungere a Supplier e Traceability. Da
fare prima che arrivino sul nodo dati riservati non cifrati.

**IPFS-5 — Backup.** Se il server del nodo si guasta, i file presenti solo
lì, come gli allegati di Supplier e Traceability, non si recuperano: sulla
catena resterebbero solo le impronte. Una parte dei file di MyCarBook è
ancora su Pinata, quindi l'account non va chiuso. Lo script di backup
(file CAR e manifest SHA-256) è pronto, a livello di nodo per tutti i pin.
Mancano la destinazione esterna e una prova di ripristino con
`ipfs dag import` su un nodo pulito.

**IPFS-6 — Residui del gateway.** I CID con il contenuto incorporato
vengono ancora serviti, come download e non come pagina: si possono
rifiutare del tutto. A lungo termine, servire IPFS da un dominio
registrabile separato da chainintegrate.it.

**Ordine consigliato**
1. IPFS-1 e IPFS-2: misura, poi decisione su routing e strategia di annuncio.
2. IPFS-3: aggiornamento di Kubo.
3. IPFS-4: quando si decide di toglierlo dai rischi accettati.
4. IPFS-5: backup, quando serve.

**Da verificare**
- Dashboard del monitor tutta verde dopo il riavvio del 16/11.
- Spazio su disco del nodo: più del 20% libero.
- Test di riavvio dopo ogni intervento che tocca Nginx o i servizi systemd.

## Controllo mensile (circa 10 minuti)

**Librerie del backend** (VPS del sito, e allo stesso modo per
traceability-registry):
```bash
cd /var/www/supplier-trust-registry/backend && npm audit --omit=dev
```
"high" o "critical" → valutare e aggiornare con una PR testata. Mai
`npm audit fix --force` direttamente in produzione.

**Richieste respinte** (VPS del sito):
```bash
sudo grep -E '" (401|403|413|429) ' /var/log/nginx/access.log | awk '{print $1, $7, $9}' | sort | uniq -c | sort -rn | head -20
```
Qualche 401/403 sparso è normale; centinaia dallo stesso IP su
`/api/ipfs/upload` o `/api/rpc` indicano tentativi di uso dall'esterno.

**Limite del gateway** (nodo IPFS):
```bash
sudo grep -c '" 429 ' /var/log/nginx/access.log
```

**Servizi e spazio**:
```bash
pm2 status                                               # colonna ↺ stabile
pm2 logs supplier-trust-registry-backend --lines 50 --nostream   # cercare "fallito"/"failed"
df -h /                                                  # sul nodo IPFS: >20% libero
sudo -u ipfs IPFS_PATH=/home/ipfs/.ipfs ipfs repo stat   # sul nodo: spazio del repo (IPFS-1)
sudo certbot renew --dry-run                             # rinnovo certificati
```
