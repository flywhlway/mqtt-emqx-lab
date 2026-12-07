-- ClickHouse 侧的摄入模型：Kafka 表引擎（消费者）+ 物化视图（搬运）+ MergeTree（落盘）
-- Kafka 引擎提供至少一次语义，所以明细表用 ReplacingMergeTree 按业务键去重，查询时加 FINAL 才是去重后的结果。
CREATE DATABASE IF NOT EXISTS iov;

-- ============ 1. 车辆遥测明细 ============
CREATE TABLE IF NOT EXISTS iov.telemetry_queue
(
    tenant String, kind String, device_id String,
    device_ts Int64, seq UInt64, trace_id String, replay UInt8,
    speed Float32, soc Float32, battery_temp Float32, motor_rpm Float32,
    lat Float64, lon Float64, odometer Float64,
    qos UInt8, broker_ts Int64, emqx_msg_id String, topic String
)
ENGINE = Kafka
SETTINGS kafka_broker_list = 'kafka:9092',
         kafka_topic_list = 'iov.telemetry.raw',
         kafka_group_name = 'clickhouse-telemetry',
         kafka_format = 'JSONEachRow',
         kafka_num_consumers = 1,
         kafka_skip_broken_messages = 1000,
         kafka_flush_interval_ms = 1000,
         input_format_skip_unknown_fields = 1;

CREATE TABLE IF NOT EXISTS iov.telemetry
(
    tenant LowCardinality(String),
    kind LowCardinality(String),
    device_id String,
    device_ts DateTime64(3),
    seq UInt64,
    trace_id String,
    replay UInt8,
    speed Float32, soc Float32, battery_temp Float32, motor_rpm Float32,
    lat Float64, lon Float64, odometer Float64,
    qos UInt8,
    broker_ts DateTime64(3),
    emqx_msg_id String,
    topic String,
    kafka_partition UInt32,
    kafka_offset UInt64,
    kafka_ts DateTime64(3),
    ingest_ts DateTime64(3) DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(ingest_ts)
PARTITION BY toDate(device_ts)
ORDER BY (tenant, device_id, device_ts, seq)
TTL toDateTime(device_ts) + INTERVAL 7 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS iov.telemetry_mv TO iov.telemetry AS
SELECT tenant, kind, device_id,
       fromUnixTimestamp64Milli(device_ts) AS device_ts,
       seq, trace_id, replay, speed, soc, battery_temp, motor_rpm, lat, lon, odometer, qos,
       fromUnixTimestamp64Milli(broker_ts) AS broker_ts,
       emqx_msg_id, topic,
       toUInt32(_partition) AS kafka_partition,
       _offset AS kafka_offset,
       ifNull(_timestamp_ms, now64(3)) AS kafka_ts
FROM iov.telemetry_queue;

-- ============ 2. Flink 10 秒窗口聚合 ============
CREATE TABLE IF NOT EXISTS iov.telemetry_agg_queue
(
    tenant String, device_id String, window_start Int64, window_end Int64,
    msg_count UInt64, avg_speed Float32, max_speed Float32, max_battery_temp Float32, min_soc Float32
)
ENGINE = Kafka
SETTINGS kafka_broker_list = 'kafka:9092',
         kafka_topic_list = 'iov.telemetry.agg10s',
         kafka_group_name = 'clickhouse-agg',
         kafka_format = 'JSONEachRow',
         kafka_skip_broken_messages = 1000,
         kafka_flush_interval_ms = 1000,
         input_format_skip_unknown_fields = 1;

CREATE TABLE IF NOT EXISTS iov.telemetry_agg
(
    tenant LowCardinality(String),
    device_id String,
    window_start DateTime64(3),
    window_end DateTime64(3),
    msg_count UInt64,
    avg_speed Float32, max_speed Float32, max_battery_temp Float32, min_soc Float32,
    ingest_ts DateTime64(3) DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(ingest_ts)
PARTITION BY toDate(window_start)
ORDER BY (tenant, device_id, window_start)
TTL toDateTime(window_start) + INTERVAL 7 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS iov.telemetry_agg_mv TO iov.telemetry_agg AS
SELECT tenant, device_id,
       fromUnixTimestamp64Milli(window_start) AS window_start,
       fromUnixTimestamp64Milli(window_end) AS window_end,
       msg_count, avg_speed, max_speed, max_battery_temp, min_soc
FROM iov.telemetry_agg_queue;

-- ============ 3. 告警（来源：EMQX 规则引擎的即时阈值 + Flink 的窗口规则）============
CREATE TABLE IF NOT EXISTS iov.alerts_queue
(
    alert_id String, source String, rule String, severity String,
    tenant String, device_id String, alert_ts Int64, message String, value Float64, threshold Float64
)
ENGINE = Kafka
SETTINGS kafka_broker_list = 'kafka:9092',
         kafka_topic_list = 'iov.alerts',
         kafka_group_name = 'clickhouse-alerts',
         kafka_format = 'JSONEachRow',
         kafka_skip_broken_messages = 1000,
         kafka_flush_interval_ms = 1000,
         input_format_skip_unknown_fields = 1;

CREATE TABLE IF NOT EXISTS iov.alerts
(
    alert_id String,
    source LowCardinality(String),
    rule LowCardinality(String),
    severity LowCardinality(String),
    tenant LowCardinality(String),
    device_id String,
    alert_ts DateTime64(3),
    message String,
    value Float64,
    threshold Float64,
    ingest_ts DateTime64(3) DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(ingest_ts)
PARTITION BY toDate(alert_ts)
ORDER BY (tenant, device_id, alert_ts, alert_id)
TTL toDateTime(alert_ts) + INTERVAL 7 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS iov.alerts_mv TO iov.alerts AS
SELECT alert_id, source, rule, severity, tenant, device_id,
       fromUnixTimestamp64Milli(alert_ts) AS alert_ts, message, value, threshold
FROM iov.alerts_queue;

-- ============ 4. 故障码（DTC）事件 ============
CREATE TABLE IF NOT EXISTS iov.dtc_queue
(
    tenant String, device_id String, device_ts Int64, seq UInt64, trace_id String,
    dtc String, ecu String, status String, description String, freeze_frame String, broker_ts Int64
)
ENGINE = Kafka
SETTINGS kafka_broker_list = 'kafka:9092',
         kafka_topic_list = 'iov.events.dtc',
         kafka_group_name = 'clickhouse-dtc',
         kafka_format = 'JSONEachRow',
         kafka_skip_broken_messages = 1000,
         kafka_flush_interval_ms = 1000,
         input_format_skip_unknown_fields = 1;

CREATE TABLE IF NOT EXISTS iov.dtc_events
(
    tenant LowCardinality(String),
    device_id String,
    device_ts DateTime64(3),
    seq UInt64,
    trace_id String,
    dtc LowCardinality(String),
    ecu LowCardinality(String),
    status LowCardinality(String),
    description String,
    freeze_frame String,
    broker_ts DateTime64(3),
    ingest_ts DateTime64(3) DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(ingest_ts)
PARTITION BY toDate(device_ts)
ORDER BY (tenant, device_id, device_ts, seq)
TTL toDateTime(device_ts) + INTERVAL 7 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS iov.dtc_mv TO iov.dtc_events AS
SELECT tenant, device_id, fromUnixTimestamp64Milli(device_ts) AS device_ts, seq, trace_id,
       dtc, ecu, status, description, freeze_frame, fromUnixTimestamp64Milli(broker_ts) AS broker_ts
FROM iov.dtc_queue;

-- ============ 5. 连接上下线事件 ============
CREATE TABLE IF NOT EXISTS iov.conn_queue
(
    event String, clientid String, username String, peername String,
    proto_ver UInt8, keepalive UInt32, clean_start UInt8, reason String, event_ts Int64
)
ENGINE = Kafka
SETTINGS kafka_broker_list = 'kafka:9092',
         kafka_topic_list = 'iov.conn.events',
         kafka_group_name = 'clickhouse-conn',
         kafka_format = 'JSONEachRow',
         kafka_skip_broken_messages = 1000,
         kafka_flush_interval_ms = 1000,
         input_format_skip_unknown_fields = 1;

CREATE TABLE IF NOT EXISTS iov.conn_events
(
    event LowCardinality(String),
    clientid String,
    username String,
    peername String,
    proto_ver UInt8,
    keepalive UInt32,
    clean_start UInt8,
    reason LowCardinality(String),
    event_ts DateTime64(3),
    ingest_ts DateTime64(3) DEFAULT now64(3)
)
ENGINE = MergeTree
PARTITION BY toDate(event_ts)
ORDER BY (clientid, event_ts)
TTL toDateTime(event_ts) + INTERVAL 7 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS iov.conn_mv TO iov.conn_events AS
SELECT event, clientid, username, peername, proto_ver, keepalive, clean_start, reason,
       fromUnixTimestamp64Milli(event_ts) AS event_ts
FROM iov.conn_queue;
