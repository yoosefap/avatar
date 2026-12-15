$sources=@{huddle='crates/sfu/src/room.rs';webrtc='src/lib.rs';sfu='src/forward.rs';str0m='src/lib.rs';apprtc='src/sfu_server.rs';'atm0s-media-server'='packages/media_core/src/cluster/room.rs';alviorelay='crates/alvio-sfu/src/lib.rs';livekit='pkg/sfu/forwarder.go';'jitsi-videobridge'='jvb/src/main/java/org/jitsi/videobridge/Conference.java';'Signal-Calling-Service'='backend/src/sfu.rs';coturn='src/server/ns_turn_allocation.c';'videocall-rs'='Cargo.toml'}
Get-ChildItem .lab/*-commits.json | ForEach-Object -Parallel {
 $c=Get-Content $_ -Raw | ConvertFrom-Json
 $name=$_.Name.Replace('-commits.json','')
 $repo=$c.html_url.Split('/')[3..4] -join '/'
 $s=$using:sources
 $file=$s[$name]
 curl.exe -fsSL --max-time 30 "https://raw.githubusercontent.com/$repo/$($c.sha)/$file" -o ".lab/$name.src"
} -ThrottleLimit 8
