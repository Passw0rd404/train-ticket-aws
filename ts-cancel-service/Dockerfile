ARG JAVA_RUNTIME_IMAGE=ghcr.io/REPLACE_ME_GITHUB_OWNER/train-ticket-java-runtime:latest
FROM ${JAVA_RUNTIME_IMAGE}

ENV OTEL_SERVICE_NAME=ts-cancel-service

LABEL maintainer="TrainTicket F1 Fault Injection"

WORKDIR /app

COPY --chmod=0644 target/ts-cancel-service-1.0.jar app.jar

EXPOSE 18885

USER 10001:10001

ENTRYPOINT ["java", "-jar", "app.jar"]
