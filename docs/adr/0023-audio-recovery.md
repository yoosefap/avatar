# 0023 · Restart low-rate video after fresh audio evidence

Accepted. Extends [0022](0022-path-quality.md) and supersedes the four-window rule for the first recovery step only when fresh audio evidence is available.

In the physical trial both receivers resumed audio before video. Reducing the encoder pause can address part of this interval. It cannot restore a missing network route.

Leave automatic audio priority after two consecutive monitoring windows at severity zero or one with fresh audio. On receive require at least 16 additional audio packets per window. On send require advancing audio RTCP timestamps and a loss report. Reset the streak for a changed path, stale data or worse impairment. Resume at the lowest active video level. Keep the four-window fallback and all later steps, manual controls, remote limits and congestion backoff. The tradeoff is a possible extra video attempt during transient relief.
