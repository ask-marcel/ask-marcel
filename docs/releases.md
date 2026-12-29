# Releases, and how to verify a zip

[Ask Marcel](../README.md) · [Guide](guide.md)

All versions are on the [release page](https://github.com/ask-marcel/ask-marcel/releases), the newest one [here](https://github.com/ask-marcel/ask-marcel/releases/latest). Each release has the tag `v<version>`, for example `v1.0.0`. The versions with the names `test-1` and `test-2` are old test versions.

## The files

| File | Content |
|:---|:---|
| `ask-marcel-win-x64.zip` | The skill for Windows x64: the text, `VERSION.json`, the license files and `bin/ask-marcel.exe` |
| `ask-marcel-linux-x64.zip` | The same for Linux x64, with the program `bin/ask-marcel` |
| `ask-marcel-macos-arm64.zip` | The same for a Mac with Apple silicon, with the program `bin/ask-marcel` |
| `<zip>.sha256` | The SHA-256 checksum (the fingerprint) of each zip |

So a release has six files: the three zips, each with its checksum. The release page also shows the checksums.

The license files in a zip are `LICENSE`, for Ask Marcel, and `THIRD-PARTY-NOTICES.txt`, for the libraries and Bun in the program.

With the GitHub command line:

```bash
gh release download v1.0.0 --repo ask-marcel/ask-marcel
```

## Verify a release zip

### 1. Compare the fingerprint

It shows that your file is the same as the file on the release page. Open the program, type the line and press Enter:

| Computer | Open | Type |
|:---|:---|:---|
| Windows | PowerShell | `Get-FileHash "$HOME\Downloads\ask-marcel-win-x64.zip" -Algorithm SHA256` |
| Mac | Terminal | `shasum -a 256 ~/Downloads/ask-marcel-macos-arm64.zip` |
| Linux | Terminal | `sha256sum ~/Downloads/ask-marcel-linux-x64.zip` |

Compare it with the fingerprint on the release page. Capital and small letters do not matter. **If one character is different, stop**: delete the file and download it again. If it is still different, do not install it, and [tell us](../SECURITY.md).

### 2. Look at the version

Read `ask-marcel/VERSION.json`: it names the version of the skill, the signer of the program (none today), and the version and the commit of each tool inside it.

### 3. Know that there is no signature yet

The programs for Windows, Mac and Linux are not signed. So your computer cannot say who made them, and on Windows this line gives `NotSigned`:

```powershell
Get-AuthenticodeSignature .\ask-marcel\bin\ask-marcel.exe
```

That is the expected answer while `VERSION.json` names no signer. It proves nothing about the file: only the fingerprint of step 1 does. Any other answer is a reason to stop and [tell us](../SECURITY.md).

### 4. Look at the program

```powershell
.\ask-marcel\bin\ask-marcel.exe --version
.\ask-marcel\bin\ask-marcel.exe paths
```

`paths` must name each tool with `"place": "package"` and the command `["<path of ask-marcel.exe>", "tool", "<tool>"]`.
