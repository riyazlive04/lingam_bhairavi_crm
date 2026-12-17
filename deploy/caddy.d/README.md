Extra Caddy sites for this server go here as *.caddy files (not in git). Example, the training copy:

```
train.example.com {
	encode zstd gzip
	reverse_proxy app-train:3000
}
```
