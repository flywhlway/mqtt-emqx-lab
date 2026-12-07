# Flink 会话集群镜像：在官方镜像上加 Kafka SQL 连接器（版本与 Flink 小版本一一对应）
ARG FLINK_IMAGE=flink:2.2.1-java17
FROM ${FLINK_IMAGE}
ARG FLINK_KAFKA_CONNECTOR=5.1.0-2.2
RUN wget -q -O /opt/flink/lib/flink-sql-connector-kafka-${FLINK_KAFKA_CONNECTOR}.jar \
      https://repo1.maven.org/maven2/org/apache/flink/flink-sql-connector-kafka/${FLINK_KAFKA_CONNECTOR}/flink-sql-connector-kafka-${FLINK_KAFKA_CONNECTOR}.jar \
 && test "$(stat -c %s /opt/flink/lib/flink-sql-connector-kafka-${FLINK_KAFKA_CONNECTOR}.jar)" -gt 1000000
COPY --chown=flink:flink jobs/ /opt/flink/jobs/
COPY --chown=flink:flink submit.sh /opt/flink/submit.sh
RUN chmod +x /opt/flink/submit.sh
