FROM node:24.17.0-slim@sha256:862263c612aa437e3037674b85419622a9d93bff80aa1eee5398dfe686375532 AS dependencies

WORKDIR /app

RUN apt-get update \
  && apt-get install --no-install-recommends --yes python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./

RUN npm ci

FROM dependencies AS builder

WORKDIR /app

COPY . .

RUN npm run build

FROM dependencies AS production-dependencies

WORKDIR /app

RUN npm prune --omit=dev

FROM node:24.17.0-slim@sha256:862263c612aa437e3037674b85419622a9d93bff80aa1eee5398dfe686375532 AS runtime

WORKDIR /app

RUN apt-get update \
  && apt-get install --no-install-recommends --yes ca-certificates libatomic1 libstdc++6 \
  && groupadd --gid 10001 shophub \
  && useradd --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin shophub \
  && mkdir -p /var/lib/shophub \
  && chown shophub:shophub /var/lib/shophub \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    SHOPHUB_DATA_DIR=/var/lib/shophub

COPY --from=builder --chown=shophub:shophub /app/.next/standalone/ ./.next/standalone/
COPY --from=builder --chown=shophub:shophub /app/operational/ ./operational/
COPY --from=builder --chown=shophub:shophub /app/database/migrations/ ./database/migrations/
COPY --from=production-dependencies --chown=shophub:shophub /app/node_modules/ ./node_modules/

USER shophub

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD ["node", "-e", "(async()=>{try{const http=require('node:http');const origin=new URL(process.env.SHOPHUB_APP_ORIGIN??'');const port=process.env.PORT??'3000';if(!/^[0-9]+$/.test(port)||Number(port)<1||Number(port)>65535)throw new Error('invalid port');const result=await new Promise((resolve,reject)=>{let request;const timer=setTimeout(()=>{request?.destroy();reject(new Error('timeout'))},4000);const fail=error=>{clearTimeout(timer);reject(error)};request=http.get({hostname:'127.0.0.1',port,path:'/api/health',headers:{Host:origin.host}},response=>{let body='';response.setEncoding('utf8');response.on('data',chunk=>{body+=chunk});response.on('end',()=>{clearTimeout(timer);resolve({statusCode:response.statusCode,body})});response.on('error',fail)});request.on('error',fail)});if(result.statusCode!==200)throw new Error('unhealthy status');const body=JSON.parse(result.body);if(body?.status!=='UP')throw new Error('unhealthy body')}catch{process.exitCode=1}})()"]

CMD ["node", "--require", "./operational/scripts/runtime/preload-compiled.cjs", "./.next/standalone/server.js"]
