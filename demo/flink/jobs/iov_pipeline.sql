-- 车联网实时计算作业：Kafka 原始遥测 → 10 秒滚动窗口聚合 + 窗口告警 → Kafka
-- 事件时间取车端采集时间 device_ts；水位线容忍 5 秒乱序，更晚到的数据（如离线补传）不再进入已关闭的窗口。
SET 'pipeline.name' = 'iov-pipeline';
SET 'execution.runtime-mode' = 'streaming';
SET 'parallelism.default' = '1';
SET 'execution.checkpointing.interval' = '10s';
SET 'table.exec.source.idle-timeout' = '5s';
SET 'table.local-time-zone' = 'UTC';

CREATE TABLE telemetry_raw (
  tenant        STRING,
  kind          STRING,
  device_id     STRING,
  device_ts     BIGINT,
  seq           BIGINT,
  trace_id      STRING,
  replay        INT,
  speed         DOUBLE,
  soc           DOUBLE,
  battery_temp  DOUBLE,
  motor_rpm     DOUBLE,
  broker_ts     BIGINT,
  event_time AS TO_TIMESTAMP_LTZ(device_ts, 3),
  WATERMARK FOR event_time AS event_time - INTERVAL '5' SECOND
) WITH (
  'connector' = 'kafka',
  'topic' = 'iov.telemetry.raw',
  'properties.bootstrap.servers' = 'kafka:9092',
  'properties.group.id' = 'flink-iov-pipeline',
  'scan.startup.mode' = 'latest-offset',
  'format' = 'json',
  'json.ignore-parse-errors' = 'true'
);

CREATE TABLE telemetry_agg (
  tenant            STRING,
  device_id         STRING,
  window_start      BIGINT,
  window_end        BIGINT,
  msg_count         BIGINT,
  avg_speed         DOUBLE,
  max_speed         DOUBLE,
  max_battery_temp  DOUBLE,
  min_soc           DOUBLE
) WITH (
  'connector' = 'kafka',
  'topic' = 'iov.telemetry.agg10s',
  'properties.bootstrap.servers' = 'kafka:9092',
  'format' = 'json',
  'sink.delivery-guarantee' = 'at-least-once'
);

CREATE TABLE alerts (
  alert_id   STRING,
  source     STRING,
  rule       STRING,
  severity   STRING,
  tenant     STRING,
  device_id  STRING,
  alert_ts   BIGINT,
  message    STRING,
  `value`    DOUBLE,
  threshold  DOUBLE
) WITH (
  'connector' = 'kafka',
  'topic' = 'iov.alerts',
  'properties.bootstrap.servers' = 'kafka:9092',
  'format' = 'json',
  'sink.delivery-guarantee' = 'at-least-once'
);

CREATE TEMPORARY VIEW win10s AS
SELECT
  tenant,
  device_id,
  window_start,
  window_end,
  COUNT(*)            AS msg_count,
  AVG(speed)          AS avg_speed,
  MAX(speed)          AS max_speed,
  MAX(battery_temp)   AS max_battery_temp,
  MIN(soc)            AS min_soc
FROM TABLE(TUMBLE(TABLE telemetry_raw, DESCRIPTOR(event_time), INTERVAL '10' SECOND))
WHERE kind = 'veh'
GROUP BY tenant, device_id, window_start, window_end;

EXECUTE STATEMENT SET
BEGIN
  INSERT INTO telemetry_agg
  SELECT tenant, device_id,
         CAST(UNIX_TIMESTAMP(CAST(window_start AS STRING)) * 1000 AS BIGINT),
         CAST(UNIX_TIMESTAMP(CAST(window_end AS STRING)) * 1000 AS BIGINT),
         msg_count, avg_speed, max_speed, max_battery_temp, min_soc
  FROM win10s;

  -- 窗口告警：整个 10 秒窗口的平均车速都超过 120 km/h，才算「持续超速」
  INSERT INTO alerts
  SELECT CONCAT('flink-overspeed-', device_id, '-', CAST(UNIX_TIMESTAMP(CAST(window_end AS STRING)) AS STRING)),
         'flink', 'sustained_overspeed', 'warning', tenant, device_id,
         CAST(UNIX_TIMESTAMP(CAST(window_end AS STRING)) * 1000 AS BIGINT),
         CONCAT('10 秒窗口平均车速 ', CAST(CAST(avg_speed AS INT) AS STRING), ' km/h，持续超速'),
         avg_speed, CAST(120 AS DOUBLE)
  FROM win10s
  WHERE avg_speed > 120;
END;
