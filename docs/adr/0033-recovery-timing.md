# 0033 · Earlier retry and video refresh on ICE recovery

Accepted 2026-12-26. Extends [the selected-pair gate](0032-ice-route.md).

## Decision

Give an established resumable session one randomized retry after 60–159 ms per ten seconds. Keep the existing exponential delay for fresh joins and repeated losses. Probe a reported interface change after 120 ms and retain the normal 400 ms delay for routine hints. A live signaling reply or authenticated resume still precedes negotiation.

On a direct restart with a single UDP relay and relay-only policy, wait 100 ms after the first relay candidate for adjacent candidates. Setup retains 250 ms. Multi-server and TCP gathering stay unchanged. A late interface may miss the shorter window. Keep rollback and the full no-candidate timeout.

For SFU peers allow 1.5 seconds of disconnection before repair. A failed state supersedes that timer. On a replacement selected pair ask for a fresh picture even if the peer remained connected. Keep the existing publication-wide 300 ms suppression. Only nominated paths may carry outbound RTP.

## Trade-offs

Earlier repair can cause unnecessary renegotiation during transient loss. Watch admission refusals, session churn, skipped sends, write failures and media gaps together. Revert the timing changes if short outages produce retry storms. Keep the RTP gate in place.

## Reproduction

Use the same [relay sampler](../../tests/relay-handover.mjs) with the 0.12.0 and candidate binaries. Run `npm run coturn` three times per binary, sequentially, with local Docker and Chrome. Each run resets UDP mappings and closes signaling. For each endpoint sample received audio packets, jitter buffer output and decoded frames with a 40 ms wait between polls. Stop once each counter advances after 1.5 seconds or mark a sample incomplete at 12 seconds. For each counter take the larger endpoint gap per run and the median across runs. Keep the later end-to-end verification time separate because it includes the sampling window.
