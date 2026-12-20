# Meu Apê 3D – apartamento de 3 quartos

Modelo 3D interativo de um apartamento de 3 quartos (~63 m²), feito com three.js.
A planta foi tirada do folheto do empreendimento (tipo I). As medidas são aproximadas.

Funciona no computador, tablet e celular. Não precisa de instalação nem de servidor próprio:
são só arquivos estáticos.

## Como abrir

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

Também funciona no GitHub Pages ou em qualquer hospedagem de arquivos estáticos.

## Deploy no Coolify

1. No Coolify: **New Resource → Public/Private Repository**, escolha este repositório e a branch.
2. **Build Pack:** `Dockerfile`. **Porta:** `80`.
3. Em **Domains**, coloque o endereço (ex.: `https://ape.seudominio.com`). O código funciona em
   qualquer domínio ou subdomínio; não precisa mudar nada no código.
4. Health check: `GET /healthz` responde `ok`.

O container usa nginx com gzip e cache longo para `vendor/` (bibliotecas).

## O que dá para fazer

- **3 visões:** 3D (girar e dar zoom), Planta (vista de cima) e Andar (primeira pessoa, com joystick no celular).
- **Móveis:** mais de 40 tipos (quarto, sala, jantar, cozinha, serviço, banheiro, decoração).
  Mover, girar, duplicar, excluir, mudar largura, profundidade, altura, altura do chão e 2 cores.
  Os modelos têm detalhe: almofadas estofadas, frestas e puxadores nas portas, cuba e torneira,
  folhas de verdade nas plantas, livros, louça. Tecido com brilho suave, madeira envernizada,
  louça esmaltada, cromado.
- **Paredes:** derrubar, levantar de novo, desenhar parede nova, meia parede, espessura,
  cor, textura (pintura, grafiato, azulejo, metrô, tijolinho, ripado, cimento, pedra, mármore),
  e colocar portas, janelas e portas de vidro.
- **Pisos:** laminado, taco, porcelanato, cerâmica, cimento queimado, mármore, carpete, liso; com cor.
- **Qualidade:** Leve (padrão no celular), Médio e Alto (padrão no computador).
  - **Desempenho:** a tela só é desenhada quando algo muda (câmera, toque, porta, cálculo de luz).
    Parado, o uso da placa de vídeo cai para perto de zero. A sombra do sol só é refeita quando
    um móvel, parede ou porta muda. As peças de cada móvel com o mesmo material viram uma malha só
    (cerca de metade das chamadas de desenho).
  - **Luz rebatida (grade de sondas):** como nos jogos. A luz que rebate em paredes, piso e
    móveis é calculada numa grade 3D de pontos, em segundo plano, quando algo muda
    (móvel, parede, porta, dia/noite). Depois custa quase nada para desenhar.
    Leve: grade de 75 cm, 1 rebatida · Médio: 60 cm, 2 rebatidas · Alto: 45 cm, 2 rebatidas.
  - **Sombra suave:** perto do objeto a sombra é nítida, longe ela borra (Médio e Alto).
  - **Bloom:** brilho suave em volta de lâmpadas e reflexos fortes (Médio e Alto).
  - **Sombra de contato** "assada" embaixo dos móveis (todos) e **GTAO** em tempo real (Alto).
- **Luz:** dia e noite, sombras e o modo **Realista**:
  path tracing na placa de vídeo do aparelho (luz indireta, reflexos, sombras suaves).
  A imagem melhora enquanto a câmera fica parada.
- **Portas:** toque ou clique na porta para abrir e fechar (no modo Andar também com a tecla E).
  Porta fechada bloqueia a passagem. Tem porta de entrada na sala.
  Cada porta abre para dentro do cômodo, com a dobradiça junto da parede. No painel da parede:
  ↔ troca o lado para onde a porta abre, ⇆ troca o lado da dobradiça.
- **Quarto ou escritório:** toque no Quarto 01 ou no Quarto 02 e use "Transformar em escritório"
  (mesa, cadeira de escritório, estante, sofá-cama). "Voltar a ser quarto" devolve cama e guarda-roupa.
- **Grade de ventilação:** abertura com lâminas (tipo veneziana). Tem duas na laje técnica, uma na fachada e outra na lateral.
- **Móveis não entram na parede:** ao arrastar, girar ou mudar o tamanho, o móvel é empurrado para fora.
- **Trena** para medir, nomes e áreas dos cômodos, desfazer/refazer.
- Salva sozinho no aparelho. Dá para baixar e abrir o projeto (.json) e tirar foto da tela.

## Atalhos (computador)

1/2/3 visões · V mover · A móveis · W parede · M trena · C altura das paredes · P realista ·
N noite · L nomes · E abrir/fechar porta (Andar) · R girar · Delete excluir · Ctrl+D duplicar · Ctrl+Z / Ctrl+Y desfazer / refazer · Esc cancelar.

## Observação

No prédio real as paredes são de concreto e o memorial não permite reforma nem mexer nos shafts.
Derrubar paredes aqui é só simulação.

## Bibliotecas

- [three.js](https://threejs.org) r187 (MIT) – em `vendor/three`
- [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) 0.0.23 e
  [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) (MIT) – em `vendor/pathtracer.js`
