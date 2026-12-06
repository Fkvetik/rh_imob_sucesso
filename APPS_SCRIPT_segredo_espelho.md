# Apps Script da planilha mãe — exigir segredo no espelho

Desde a 3.9.58 a extensão não manda mais o lead direto para o Apps Script:
ele passa por `https://www.rhimob.com.br/api/ext-espelho-planilha`, que confere
a sessão do operador e manda junto o campo `segredo`.

## Passo a passo

1. Abra a planilha > **Extensões > Apps Script**.
2. **Configurações do projeto** (engrenagem) > **Propriedades do script** >
   adicionar `SEGREDO` com o valor do arquivo
   `Projetos\SEGREDO_PLANILHA_APPS_SCRIPT.txt`.
3. No `doPost(e)`, logo depois de ler o corpo (o `JSON.parse(e.postData.contents)`),
   cole:

```js
  // Só aceita espelho vindo do servidor rhimob.com.br (que conhece o segredo).
  if (corpo.action === 'mirror_lead') {
    var segredo = PropertiesService.getScriptProperties().getProperty('SEGREDO');
    if (!segredo || corpo.segredo !== segredo) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'nao autorizado' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
```

   (troque `corpo` pelo nome da variável que o seu `doPost` usa para o JSON.)

4. **Implantar > Gerenciar implantações** > lápis na implantação atual >
   Versão: **Nova versão** > Implantar. (Assim o endereço continua o mesmo.)

Só faça o passo 3/4 **depois** que a variável `GAS_ESPELHO_SEGREDO` estiver no
Vercel — senão o espelho para até ela entrar.
