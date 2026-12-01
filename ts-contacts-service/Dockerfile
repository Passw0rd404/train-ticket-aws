ARG JAVA_RUNTIME_IMAGE=ghcr.io/REPLACE_ME_GITHUB_OWNER/train-ticket-java-runtime:latest
FROM ${JAVA_RUNTIME_IMAGE}

ENV OTEL_SERVICE_NAME=ts-contacts-service

WORKDIR /app

COPY --chmod=0644 target/ts-contacts-service-1.0.jar app.jar

EXPOSE 12347
USER 10001:10001

ENTRYPOINT ["java", "-jar", "app.jar"]
