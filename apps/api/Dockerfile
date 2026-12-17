FROM node:22-alpine AS base
WORKDIR /app

RUN apk add --no-cache openssl

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/api/package.json apps/api/package.json

RUN npm install --include=dev --workspace=@orgflow/shared --workspace=@orgflow/api --include-workspace-root

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN npm run build --workspace=@orgflow/shared
RUN npx --workspace=@orgflow/api prisma generate
RUN npm run build --workspace=@orgflow/api

EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy --schema apps/api/prisma/schema.prisma && npx tsx apps/api/prisma/provision-developer.ts && node apps/api/dist/src/main.js"]
