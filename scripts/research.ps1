$repos = 'aron98/huddle','webrtc-rs/webrtc','webrtc-rs/sfu','algesten/str0m','webrtc-rs/apprtc','security-union/videocall-rs','8xFF/atm0s-media-server','Piyoxz/alviorelay','livekit/livekit','jitsi/jitsi-videobridge','signalapp/Signal-Calling-Service','coturn/coturn'
New-Item .lab -ItemType Directory -Force | Out-Null
$repos | ForEach-Object -Parallel {
 $r=$_
 $name=$r.Split('/')[1]
 foreach($path in 'commits/HEAD','','releases/latest','git/trees/HEAD?recursive=1'){
 $type=$path.Split('/')[0]
 $url="https://api.github.com/repos/$r/$path".TrimEnd("/")
 curl.exe -fsSL --max-time 25 $url -o ".lab/$name-$type.json"
 }
} -ThrottleLimit 6

