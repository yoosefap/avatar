# Priorities
1. Keep the two- and three-context media gates green. Verify LAN on physical clients. Check privacy of host credentials when duplicating tabs. Complete str0m comparison and dependency audit.
2. Run sustained connection churn and network impairment under isolated Linux test namespaces. Measure packet gaps, CPU, RSS, freezes and reconnection time. Extend the local TURN/UDP and ICE restart checks to physical devices and validate the quality thresholds across providers.
3. Consider multiplexing downstream media and simulcast after profiling. Benchmark one-to-many and full rooms beginning at two and five users. No capacity expansion before admission review.
4. Production identity, short-lived invitations, audit logs, storage, API contracts and SDKs precede public deployment. Recording requires consent and retention policy. Educational modules stay outside RTP. Hybrid topology and horizontal scaling require separate ADRs and tests.
