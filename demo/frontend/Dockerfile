# 第一阶段：构建静态资源
FROM node:24.21.0-alpine3.24 AS build
WORKDIR /app
RUN npm install -g pnpm@12.4.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm exec vue-tsc --noEmit && pnpm exec vite build

# 第二阶段：Nginx 托管静态文件，并把 /api、/ws 反向代理到后端
FROM nginxinc/nginx-unprivileged:1.30.5-alpine3.24
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
