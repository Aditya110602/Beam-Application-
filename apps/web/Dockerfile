FROM node:22-alpine AS base
WORKDIR /app

ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}

COPY package.json tsconfig.base.json ./
COPY package-lock.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm ci --include=dev --workspace=@orgflow/shared --workspace=@orgflow/web --include-workspace-root

COPY packages/shared packages/shared
COPY apps/web apps/web

RUN npm run build --workspace=@orgflow/shared
RUN npm run build --workspace=@orgflow/web

EXPOSE 3000
CMD ["npm", "run", "start", "--workspace=@orgflow/web"]
