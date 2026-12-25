# Records docs/cli-demo.gif with charmbracelet/vhs. Run from the repo root:
#   vhs docs/demo.tape
#
# Questions in fixture order: 1 "Hesap bilgileri" (new), 2 "Ad Soyad" (new),
# 3 "Telefon numarası" (new), 4 "Hesabınızı herkese açık yapın" (new), 5 "Kaydet" (ambiguous).
# Menu for a new text: Create new key, Use another existing key, Skip, Undo, Save, Apply.

Output docs/cli-demo.gif

Require node
Require npm

Set Shell "bash"
Set FontSize 18
Set Width 1200
Set Height 820
Set Padding 20
Set TypingSpeed 50ms
Set WindowBar Colorful

# Start fresh: demo:cli:reset deletes .demo/ (and any saved session) and copies fixtures/ again.
Type "npm run demo:cli:reset"
Enter
Wait+Screen@20s /Hesap bilgileri/
Sleep 2s

# Question 1, "Hesap bilgileri": create a new key, keep the suggested key and the Turkish text.
Enter
Wait+Screen /Key/
Sleep 1s
Enter
Wait+Screen /Turkish text/
Sleep 500ms
Enter
Wait+Screen /English text/
Type "Account details"
Sleep 500ms
Enter
Wait+Screen /Ad Soyad/
Sleep 2s

# Question 2, "Ad Soyad": skip it.
Down 2
Sleep 500ms
Enter
Wait+Screen /Telefon/
Sleep 2s

# Question 3: press Ctrl+C. The answers so far are saved, no file is changed.
Ctrl+C
Wait+Screen /Progress saved/
Sleep 3s

# Run again (without reset) and continue the saved session.
Type "npm run demo:cli"
Enter
Wait+Screen /Continue where you left off/
Sleep 2s
Enter
Wait+Screen /Telefon/
Sleep 1500ms

# Questions 3 and 4: skip quickly to reach the ambiguous text.
Down 2
Enter
Wait+Screen /herkese/
Sleep 1s
Down 2
Enter

# Question 5, "Kaydet": matches two existing keys. Pick the first, common.save.
Wait+Screen /Matches 2 existing keys/
Sleep 2500ms
Enter
Sleep 2s

# Leave with the progress saved.
Ctrl+C
Wait+Screen /Progress saved/
Sleep 3s
