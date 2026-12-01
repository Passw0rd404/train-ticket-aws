ARG JAVA_RUNTIME_IMAGE=ghcr.io/REPLACE_ME_GITHUB_OWNER/train-ticket-java-runtime:latest
FROM ${JAVA_RUNTIME_IMAGE}

ENV OTEL_SERVICE_NAME=ts-consign-price-service

COPY --chmod=0644 target/ts-consign-price-service-1.0.jar /app/
USER 10001:10001

CMD ["java", "-Xmx200m",  "-jar", "/app/ts-consign-price-service-1.0.jar"]

EXPOSE 16110
