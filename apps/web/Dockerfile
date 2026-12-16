FROM node:22-alpine AS base
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm install --include=dev --workspace=@orgflow/shared --workspace=@orgflow/web --include-workspace-root

COPY packages/shared packages/shared
COPY apps/web apps/web

RUN npm run build --workspace=@orgflow/shared
RUN npm run build --workspace=@orgflow/web

EXPOSE 3000
CMD ["npm", "run", "start", "--workspace=@orgflow/web"]
