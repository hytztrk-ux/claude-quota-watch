# claude-quota-watch

[Türkçe](#türkçe) | [English](#english)

## Türkçe

Claude Code'un istem kutusunun hemen üstünde, tek satırlık ince bir bantta üç kotayı canlı gösterir:

- **AGY**: Antigravity / Gemini kotası (`agy` komut satırı aracından)
- **Claude**: Claude planı (Claude Code'un kendi kullanım verisi)
- **GPT**: ChatGPT / Codex kotası (Codex CLI'den)

```
AGY  oturum %11  hafta %59  |  Claude  oturum %24  hafta %90  |  GPT  oturum %3  hafta %22
```

Her havuz için 5 saatlik **oturum** ve **haftalık** pencerenin *kullanılan* yüzdesi gösterilir. Masaüstü uygulamasında rakamların altına ince bir çubuk çizilir, terminalde yalnızca metin görünür. %85 ve üzeri uyarı rengine döner.

- **`/kota`** komutu kotaları hemen yeniler ve ayrıntıyı yazar: tüm pencereler, sıfırlanma zamanları (yerel saatle), Antigravity'nin "Claude ve GPT modelleri" havuzu ve Claude planının ek pencereleri (örneğin Sonnet haftası).
- Bant kendiliğinden **5 dakikada bir** yenilenir. Claude planı, bir plan penceresi değiştikçe Claude Code'un bildirimiyle de (ek süreç çalıştırmadan) güncellenir.
- Bir okuma başarısız olursa son iyi değerler italik ve gri çubukla kalır; hiç değer yoksa havuzun adı "okunamadı" diye görünür. Diğer havuzlar bundan etkilenmez.

### Gereksinimler

- **Claude Code**: eklenti ve hooks modülü destekleyen güncel bir sürüm (terminal ya da masaüstü uygulaması).
- **İsteğe bağlı, AGY için:** Antigravity CLI (`agy`), `PATH` üzerinde ve oturum açılmış olmalı. Windows'ta `PATH`'te bulunamazsa varsayılan kurulum yeri (`%LOCALAPPDATA%\agy\bin\agy.exe`) denenir.
- **İsteğe bağlı, GPT için:** ChatGPT hesabınızla oturum açmış **Codex CLI** (`codex`) ve yardımcı betiği çalıştırmak için `PATH`'te **Node.js** (`node`). Eklenti `codex app-server`'ı kısa süreliğine başlatıp hesabın limitlerini sorar (`account/rateLimits/read`): istem göndermez, kota harcamaz, kimlik bilgisi okumaz (oturumu Codex'in kendisi yönetir).
- **Claude için:** ek kurulum yok; plan limitleri bildirilen bir Claude aboneliği gerekir (API anahtarıyla kullanımda bu havuz görünmez).

Kurulu olmayan ya da yanıt vermeyen bir araç için yalnızca o havuz "okunamadı" görünür; diğerleri çalışmaya devam eder.

Windows'ta geliştirilip denendi. macOS ve Linux'ta programların yolları ortama göre çözülür, ancak bu sistemlerde ayrıca doğrulanmadı.

### Kurulum

Terminal oturumunun istem satırında:

```
/plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

Bir kabuktan (shell):

```
claude plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

Masaüstü uygulamasında: istem kutusunun yanındaki **+** düğmesine tıklayın, sonra **Plugins**, **Add marketplace** ile `hytztrk-ux/claude-quota-watch` adresini ekleyin, ardından **Add plugin**.

Terminalde önce `Add marketplace?` sorusu gelir, `y` ile yanıtlayın; sonra kapsamı (scope) seçin (en üstteki `user`, Enter ile). Kurulum bitince eklenti etkinleşir.

Güncelleme: `claude plugin update quota-watch@claude-quota-watch`. Kaldırma: `claude plugin uninstall quota-watch@claude-quota-watch`.

### Ne çalıştırır?

| Havuz | Çalışan |
| --- | --- |
| AGY | `agy usage --json` |
| GPT | `node <eklenti klasörü>/bin/codex-usage.mjs` (içinden `codex app-server`) |
| Claude | Claude Code'un kendi kullanım verisi (ayrı süreç yok) |

Eklenti kendi başına ağ isteği yapmaz, başka yere veri göndermez; yalnızca yukarıdaki yerel programları çalıştırır.

### Sorun giderme

- **AGY okunamadı:** terminalde `agy usage --json` çalışıyor mu? `agy` `PATH`'te ve oturum açık mı?
- **GPT okunamadı:** `node --version` ve `codex` çalışıyor mu? Codex'e ChatGPT hesabınızla giriş yapılmış mı?
- **Claude görünmüyor:** hesap bir abonelik değilse plan limitleri bildirilmez; bu normaldir.

### Geliştirme

```
claude plugin validate .
claude plugin test .
```

- `hooks/register.tsx`: bant, `/kota` komutu ve yenileme
- `hooks/quota.ts`: çıktı çözümleyiciler ve metin biçimleri
- `bin/codex-usage.mjs`: Codex'ten ChatGPT limitlerini sorar
- `lib/frames.mjs`: JSON-RPC satır çözümleyici

## English

**claude-quota-watch** shows your Antigravity (Gemini), Claude plan and ChatGPT (Codex) quotas as one compact band right above the Claude Code prompt: for each pool, the used percentage of its 5-hour session and its weekly window (a thin bar in the desktop app, plain text in the terminal, warning colour from 85%). It refreshes every 5 minutes; the `/kota` command refreshes at once and prints the details with reset times. The labels are Turkish: "oturum" is the session, "hafta" the week.

### Requirements

- Claude Code (a current version with plugin hooks-module support).
- Optional, for AGY: the Antigravity CLI `agy` on the PATH and signed in. On Windows it is also looked up at its default install location (`%LOCALAPPDATA%\agy\bin\agy.exe`).
- Optional, for GPT: the Codex CLI signed in with ChatGPT (`codex`), and `node` on the PATH to run the helper script. The plugin starts `codex app-server` briefly and asks for the account's rate limits: no prompt is sent, no quota is spent, and no credentials are read.
- Claude needs nothing extra (a Claude subscription that reports plan limits).

A pool whose tool is missing or fails shows "okunamadı" (unavailable); the others keep working. Developed and tested on Windows; on macOS and Linux the program paths are resolved from the environment but not separately verified.

### Install

At the prompt of a terminal session:

```
/plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

From a shell:

```
claude plugin install quota-watch --marketplace hytztrk-ux/claude-quota-watch
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `hytztrk-ux/claude-quota-watch`, then Add plugin.

In a terminal you are first asked `Add marketplace?`: answer `y`, then choose a scope (`user` is listed first; press Enter).

## License / Lisans

MIT, see [LICENSE](LICENSE).
