FROM node:22.22.0-bookworm-slim AS build
WORKDIR /board
RUN corepack enable && corepack prepare yarn@1.22.22 --activate
COPY package.json yarn.lock .npmrc ./
COPY packages ./packages
RUN yarn install --frozen-lockfile --non-interactive && yarn cache clean
COPY tutor ./tutor
COPY tsconfig.json ./
RUN yarn tutor:build

FROM caddy:2.10-alpine
COPY --from=build /board/tutor/dist/ /srv/board/
COPY LICENSE /srv/board/LICENSE
