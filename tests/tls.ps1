# PowerShell 7. Test-only self-signed leaf pinned for this Node process.
$ErrorActionPreference='Stop'
New-Item .lab -ItemType Directory -Force | Out-Null
$rsa=[Security.Cryptography.RSA]::Create(2048)
$req=[Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=127.0.0.1',$rsa,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
$san=[Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
$san.AddIpAddress([IPAddress]::Loopback)
$req.CertificateExtensions.Add($san.Build())
$cert=$req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-1),[DateTimeOffset]::UtcNow.AddMinutes(10))
$dir=(Resolve-Path .lab).Path
$leaf=Join-Path $dir "$([guid]::NewGuid()).pem"
$key=Join-Path $dir "$([guid]::NewGuid()).pem"
try{
 $cert.ExportCertificatePem() | Set-Content -LiteralPath $leaf
 $rsa.ExportPkcs8PrivateKeyPem() | Set-Content -LiteralPath $key
 node tests/tls.mjs $leaf $key
 if($LASTEXITCODE){throw 'HTTPS test failed'}
}finally{
 $rsa.Dispose()
 Remove-Item -LiteralPath $key,$leaf -ErrorAction SilentlyContinue
}
