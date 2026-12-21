# Serves the static site rendered by scripts/render-site.mjs into site/. There
# is nothing to compile here, so one stage is enough.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24
# The base image lags behind Alpine's security fixes, and the image scan
# blocks on them.
USER root
RUN apk upgrade --no-cache
USER 101
COPY hosting/nginx.conf /etc/nginx/conf.d/default.conf
COPY site /usr/share/nginx/html
COPY hosting/well-known /usr/share/nginx/html/.well-known
# Mail signatures load this logo by URL, so its path must never change.
COPY hosting/signature /usr/share/nginx/html/signature
# A broken config fails here instead of in a revision that never starts.
RUN nginx -t
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
