# Karaokê Festa

Karaokê para PC (Windows) com fila pelo celular, nota, torneio, fotos e estatísticas.

## Usar já (sem instalar)
1. Descompacte `Karaoke-Festa-1.4.2-Windows.zip` numa pasta.
2. Abra `Karaoke Festa.exe`.
3. Na primeira vez, o Windows pergunta sobre o firewall: marque **Redes privadas** e permita. Sem isso, os celulares não conseguem entrar.
4. Abrem duas janelas: **Operação** (no seu monitor) e **Tela do público**. Se houver uma TV ou projetor ligado no HDMI, a tela do público já abre nele em tela cheia.

Os convidados leem o QR Code com o celular, que precisa estar **no mesmo Wi-Fi** do computador.

## Celular não abre a página?
1. Na tela Ao vivo, em "Endereço usado no QR Code", veja se o IP escolhido é o do Wi-Fi ou do cabo de rede do computador, e não de VPN ou máquina virtual.
2. Confira o IP do celular (Configurações > Wi-Fi > rede conectada). Os três primeiros números precisam ser iguais aos do computador (ex.: 192.168.1.x nos dois).
3. Clique em "🛡️ Liberar no firewall do Windows" e aceite o pedido de administrador. Se ainda bloquear, abra `wf.msc` > Regras de Entrada e apague regras "Karaoke Festa" com círculo vermelho (Bloquear), e marque a rede como "Rede privada".
4. No roteador, a rede de convidados e o isolamento de clientes (isolamento de AP) impedem um aparelho de ver o outro. Use a rede principal.

## Letra no celular
Os convidados têm a aba **🎤 Letra** na página do QR Code. Ela mostra o mesmo vídeo ou letra (MP3+G) do telão, sincronizado e **sem som por padrão**. Um toque no botão liga o som no celular, e o botão Tela cheia aumenta a imagem. Se a letra parecer adiantada ou atrasada naquele celular, use os botões ⏪ / ⏩ para um ajuste fino (fica salvo no aparelho; toque no texto do ajuste para zerar). Quando chega a vez de alguém, o celular dessa pessoa vibra e avisa. Para desligar o recurso, use Configurações > "Permitir ver a letra no celular".

## Dueto, votação, recados e ranking
- **Dueto:** ao adicionar uma música (no celular ou no computador), preencha o nome da outra pessoa. Os dois nomes aparecem no telão e, no torneio, a nota vale para os dois.
- **Votação da plateia:** ligue em Configurações. No fim de cada música, os celulares votam de 1 a 5 estrelas. A média entra na nota com o peso que você escolher (com a pontuação desligada, a nota vem só da plateia). Quem pôs a música na fila não vota em si mesmo.
- **Recados:** na aba Reagir do celular. Com a aprovação ligada, os recados aparecem no painel "Recados" da tela Ao vivo para aprovar (✔) ou recusar (✕). O organizador também pode mandar avisos (📢).
- **Ranking de cantores:** em Estatísticas, com medalhas (maior nota, quem mais cantou, mais reações e melhor média) e o botão "Mostrar ranking no telão".

## Importar suas músicas
Use o botão **📥 Importar músicas** ou **📁 Importar pasta**, na tela "Ao vivo" ou em Configurações. Também dá para arrastar os arquivos para a janela de operação. Os arquivos são copiados para `%APPDATA%\Karaoke Festa\Acervo importado`. Se o acervo for muito grande, use **+ Adicionar pasta** em Configurações: o programa lê a pasta direto do disco, sem copiar nada.

Formatos aceitos:
- **Tocam direto:** MP4, MKV, WEBM, MOV, M4V, MP3, M4A, OGG, WAV, FLAC, AAC.
- **MP3+G (CDG):** o .cdg e o .mp3 precisam ter o mesmo nome. A letra aparece sincronizada no telão, e a mudança de tom funciona.
- **ZIP:** o programa descompacta sozinho os pacotes com MP3+G ou vídeos dentro.
- **Convertidos automaticamente para MP4:** AVI, WMV, MPG, MPEG, VOB, FLV, 3GP, DIVX, TS, ASF, RMVB e WMA. A conversão roda em segundo plano, e a música aparece na busca quando termina.
- **Não suportados:** KAR/MIDI e KFN (formato fechado da KaraFun). Esses arquivos são ignorados, e o programa mostra quantos ficaram de fora.

## Gerar o instalador (.exe) no Windows
Com o Node.js 20 ou mais novo instalado, rode na pasta do código:
```
npm install
npm run dist
```
O instalador fica na pasta `dist`. Para testar sem empacotar, rode `npm start`.

## Onde ficam os dados
Em `%APPDATA%\Karaoke Festa`: configurações, histórico, estatísticas (`karaoke-data.json`), fotos (`photos`) e logo e fundo (`assets`).

## Observações
- A busca no YouTube funciona sem chave. Se um dia ela parar, crie uma chave grátis da "YouTube Data API v3" no Google Cloud e cole em Configurações.
- Alguns vídeos não podem ser tocados fora do YouTube, por bloqueio do dono do vídeo. Nesse caso, o programa avisa e pula para a próxima música.
- A mudança de tom só funciona com arquivos do seu acervo, porque o player do YouTube não permite alterar o áudio.
