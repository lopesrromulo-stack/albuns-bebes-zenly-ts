# Álbum Bebês | Publicação com Stripe Live

Este pacote contém a landing page, as imagens, o checkout incorporado e o servidor Node.js. Use Node.js 22.12+ e uma hospedagem que execute Node.js. A LP e a API podem usar o mesmo domínio HTTPS ou domínios separados.

## Instalação

1. Descompacte o ZIP, execute npm ci e npm run build e configure as variáveis na área de segredos da hospedagem. O .env.example lista os nomes. O arquivo .env, se usado, fica no servidor e fora de public/.
2. Defina APP_ORIGIN como o domínio público completo, por exemplo https://album.exemplo.com, sem barra final. A hospedagem deve encaminhar HTTPS ao servidor e definir PORT se necessário.
3. Na Stripe em modo produção, configure STRIPE_PUBLISHABLE_KEY (pk_live_) e STRIPE_SECRET_KEY (rk_live_ ou sk_live_) da mesma conta. Uma chave restrita precisa criar e consultar Checkout Sessions. Verifique se cartão e Pix estão disponíveis no modo produção dessa conta.
4. Na Stripe, crie um destino de webhook no endereço do site seguido de /api/webhook. Selecione checkout.session.completed e checkout.session.async_payment_succeeded. Configure o segredo de assinatura desse destino como STRIPE_WEBHOOK_SECRET.
5. Configure DELIVERY_WEBHOOK_URL e DELIVERY_WEBHOOK_TOKEN para conectar a automação de entrega descrita abaixo, e ORDERS_DIR para um diretório persistente e gravável.
6. Execute npm start e confira os dois pacotes e a entrega antes de mandar tráfego para a página. npm test roda testes isolados com dados simulados.

O servidor define o preço do Básico em R$ 10,00 e o do Premium em R$ 16,90, em pagamento único. Opcionalmente, STRIPE_PRICE_BASIC e STRIPE_PRICE_PREMIUM podem apontar para os preços correspondentes na conta de produção. A integração exige valores em BRL e preserva o fluxo incorporado. Nenhum desconto adicional foi aplicado.

## Entrega do acesso

Após receber um evento Stripe com assinatura válida e confirmar payment_status=paid, o servidor faz POST para DELIVERY_WEBHOOK_URL, com Authorization: Bearer <DELIVERY_WEBHOOK_TOKEN>, Idempotency-Key igual ao ID da sessão Stripe e JSON com id, plan (basic ou premium), amount (centavos), currency e phone. A consulta do navegador não dispara a entrega.

Configure a automação de WhatsApp para autenticar a requisição, aceitar cada ID apenas uma vez, enviar o acesso do pacote correspondente e retornar HTTP 2xx após gravar o pedido de forma durável. Quando a automação responde com erro, a notificação de pagamento falha para que a Stripe possa reenviar. A checagem local evita repetir o envio após sucesso em um único servidor. O destino deve usar o ID para deduplicar também em caso de reinício ou múltiplas instâncias. O servidor não inclui os arquivos dos álbuns nem uma conta de WhatsApp.

O ZIP contém código e dependências declaradas no package-lock.json. Credenciais de produção, domínio e automação precisam ser configurados na hospedagem. Nenhuma cobrança de produção foi executada na validação deste pacote.

- Stripe [Chaves de API](https://docs.stripe.com/keys) · [Checkout incorporado](https://docs.stripe.com/checkout/embedded/quickstart) · [Confirmação e entrega](https://docs.stripe.com/checkout/fulfillment)

## Importar para teste na Zenly pelo GitHub

Esta cópia migra as interações da página e o modal Stripe para TypeScript, preservando o layout. O comando npm run build executa a checagem de tipos e gera a pasta dist com Vite. Envie o conteúdo do ZIP de código ao GitHub, com index.html, src/, public/ e package.json na raiz. Esta versão serve para verificar se a Zenly lista um projeto Vite/TypeScript no importador.

Se a Zenly hospedar apenas o resultado estático, publique server.mjs em um serviço Node.js e configure APP_ORIGIN com o domínio da LP na Zenly. Preencha apiOrigin em public/checkout-config.json com o endereço HTTPS da API e faça um novo build. Quando Node servir toda a aplicação, mantenha apiOrigin vazio. Nenhuma chave secreta deve entrar nos arquivos públicos.

## Publicar a LP e a API juntas na Railway

Use esta pasta como fonte de um único serviço Node.js. O Dockerfile inicia o servidor que entrega a LP e a API no mesmo domínio. Configure os segredos nas variáveis do serviço. Gere um domínio HTTPS e defina esse mesmo endereço em APP_ORIGIN. Deixe apiOrigin de checkout-config.json com o valor vazio deste pacote para a página consultar a API no próprio domínio. Configure o webhook da Stripe nesse domínio e monte armazenamento persistente para ORDERS_DIR antes de liberar vendas.

- Railway [Dockerfile](https://docs.railway.com/builds/dockerfiles) · [Volumes](https://docs.railway.com/guides/volumes)
