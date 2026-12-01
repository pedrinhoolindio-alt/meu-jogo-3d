"""Avatar do vilão Lorde Eduardo Cavalcante a partir da foto (sem IA/API).

Mesmo traço de quadrinhos dos aliados (scripts/make-avatars.py), mas com visual de "lorde sombrio":
  1. Rosto preservado: suavização com bordas + cores quantizadas + contorno
  2. Cores frias e dessaturadas, sombras profundas
  3. Luz de recorte VERMELHA dos dois lados e fundo escuro com brilho carmesim e fumaça
  4. Capa negra de gola alta com placas de armadura e o emblema da Armada do Caos

Uso: python3 scripts/make-villain.py assets-src/originals/eduardo.png assets-src/portraits/eduardo.jpg
"""
import sys
import cv2
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
W, H = 600, 720
rng = np.random.default_rng(7)

src = cv2.imread(SRC)
h0, w0 = src.shape[:2]
# Foto reduzida e centralizada (sobra espaço para a capa e o fundo); fora dela é tudo fundo
pw = int(W * 0.86)
ph = int(h0 * pw / w0)
top = 40
img = np.zeros((H, W, 3), np.uint8)
photo = cv2.resize(src, (pw, ph), interpolation=cv2.INTER_AREA)
ph = min(ph, H - top)
img[top:top + ph, (W - pw) // 2:(W - pw) // 2 + pw] = photo[:ph]

# ---------------- Máscara da pessoa (GrabCut) ----------------
# Máscara inicial: fora da foto = fundo; rosto (elipse) = pessoa com certeza; tronco = provável pessoa
mask = np.full((H, W), cv2.GC_BGD, np.uint8)
px0 = (W - pw) // 2
mask[top:top + ph, px0:px0 + pw] = cv2.GC_PR_BGD
fc = (W // 2, top + int(ph * 0.5))
cv2.ellipse(mask, fc, (int(pw * 0.36), int(ph * 0.46)), 0, 0, 360, int(cv2.GC_PR_FGD), -1)
cv2.ellipse(mask, fc, (int(pw * 0.22), int(ph * 0.3)), 0, 0, 360, int(cv2.GC_FGD), -1)
cv2.rectangle(mask, (W // 2 - int(pw * 0.38), top + int(ph * 0.86)), (W // 2 + int(pw * 0.38), top + ph - 1), int(cv2.GC_PR_FGD), -1)
bgm, fgm = np.zeros((1, 65)), np.zeros((1, 65))
cv2.grabCut(img, mask, None, bgm, fgm, 8, cv2.GC_INIT_WITH_MASK)
m = np.where((mask == 1) | (mask == 3), 1.0, 0.0).astype(np.float32)
m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
# Limita ao contorno da cabeça e dos ombros (elipse suave): o GrabCut sozinho deixa pedaços do fundo
lim = np.zeros((H, W), np.float32)
cv2.ellipse(lim, (fc[0], fc[1] - int(ph * 0.04)), (int(pw * 0.31), int(ph * 0.43)), 0, 0, 360, 1.0, -1)
cv2.rectangle(lim, (W // 2 - int(pw * 0.17), fc[1]), (W // 2 + int(pw * 0.17), H), 1.0, -1)
lim = cv2.GaussianBlur(lim, (0, 0), 14)
m = m * lim
m = cv2.GaussianBlur(m, (31, 31), 0)[..., None]

# ---------------- Traço de quadrinhos ----------------
lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
lab[..., 0] = cv2.createCLAHE(clipLimit=2.4, tileGridSize=(6, 6)).apply(lab[..., 0])
base = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
base = cv2.fastNlMeansDenoisingColored(base, None, 6, 6, 7, 21)
flat = base
for _ in range(6):
    flat = cv2.bilateralFilter(flat, 9, 40, 9)
data = flat.reshape(-1, 3).astype(np.float32)
crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0)
_, lbl, ctr = cv2.kmeans(data, 12, None, crit, 3, cv2.KMEANS_PP_CENTERS)
flat = ctr.astype(np.uint8)[lbl.flatten()].reshape(flat.shape)
gray = cv2.medianBlur(cv2.cvtColor(base, cv2.COLOR_BGR2GRAY), 5)
edges = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 17, 9)
edges = cv2.GaussianBlur(cv2.medianBlur(edges, 5), (3, 3), 0).astype(np.float32) / 255
art = flat.astype(np.float32) * (0.2 + 0.8 * edges[..., None])

# ---------------- Grade "lado sombrio": frio, dessaturado, contraste alto ----------------
g = cv2.cvtColor(art.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)[..., None]
art = art * 0.6 + g * 0.4  # dessatura (mantém um pouco do tom de pele)
art = art * np.array([1.08, 0.95, 0.9])  # puxa para o azul-acinzentado (BGR)
art = np.clip((art - 128) * 1.2 + 100, 0, 255)  # sombras mais fundas

# Luz de recorte vermelha dos dois lados (mais forte nas bordas do rosto)
xs = np.linspace(-1, 1, W)[None, :]
ys = np.linspace(0, 1, H)[:, None]
rim = (np.clip(np.abs(xs) * 1.6 - 0.55, 0, 1) ** 1.5) * np.clip(1.2 - ys * 0.6, 0, 1)
red = np.array([30, 30, 255], np.float32)
art = art + red * rim[..., None] * 0.75 * (g / 255 + 0.35)

# ---------------- Fundo: escuro com brilho carmesim e fumaça ----------------
cx, cy = W * 0.5, H * 0.38
d = np.sqrt(((np.arange(W)[None, :] - cx) / W) ** 2 + ((np.arange(H)[:, None] - cy) / H) ** 2)
bg = np.zeros((H, W, 3), np.float32) + np.array([6, 4, 14], np.float32)
bg += np.array([10, 12, 150], np.float32) * np.clip(1 - d * 1.9, 0, 1)[..., None]
smoke = cv2.GaussianBlur(rng.random((H // 8, W // 8)).astype(np.float32), (0, 0), 2)
smoke = cv2.resize(smoke, (W, H), interpolation=cv2.INTER_CUBIC)
bg += np.array([8, 8, 60], np.float32) * smoke[..., None]
art = art * m + bg * (1 - m)

# ---------------- Capa negra de gola alta + armadura ----------------
cape = np.zeros((H, W), np.uint8)
neck_y = int(H * 0.80)
pts = np.array([[0, H], [0, int(H * 0.86)], [int(W * 0.12), int(H * 0.78)], [int(W * 0.30), neck_y - 40],
                [int(W * 0.36), neck_y + 10], [int(W * 0.5), neck_y + 40], [int(W * 0.64), neck_y + 10],
                [int(W * 0.70), neck_y - 40], [int(W * 0.88), int(H * 0.78)], [W, int(H * 0.86)], [W, H]], np.int32)
cv2.fillPoly(cape, [pts], 255)
capef = cv2.GaussianBlur(cape.astype(np.float32) / 255, (5, 5), 0)[..., None]
shade = (0.35 + 0.65 * np.clip(1 - ys * 1.05, 0, 1))[..., None] * 0 + 1
cape_col = np.zeros((H, W, 3), np.float32) + np.array([14, 12, 16], np.float32)
# Dobras da capa
for x in np.linspace(W * 0.05, W * 0.95, 9):
    fold = np.exp(-((np.arange(W)[None, :] - x) / 14.0) ** 2) * np.clip((ys - 0.8) * 5, 0, 1)
    cape_col += np.array([22, 20, 26], np.float32) * fold[..., None]
art = art * (1 - capef) + cape_col * capef
# Capuz escuro emoldurando o rosto (abertura um pouco menor que o contorno da cabeça)
hood = np.zeros((H, W), np.float32)
hc = (fc[0], fc[1] - int(ph * 0.06))
# Silhueta do capuz: elipse com o topo pontudo (triângulo) e caindo sobre os ombros
cv2.ellipse(hood, hc, (int(pw * 0.42), int(ph * 0.55)), 0, 0, 360, 1.0, -1)
cv2.fillPoly(hood, [np.array([[hc[0] - int(pw * 0.3), hc[1] - int(ph * 0.3)], [hc[0], hc[1] - int(ph * 0.68)], [hc[0] + int(pw * 0.3), hc[1] - int(ph * 0.3)]], np.int32)], 1.0)
cv2.rectangle(hood, (W // 2 - int(pw * 0.43), hc[1]), (W // 2 + int(pw * 0.43), H), 1.0, -1)
opening = np.zeros((H, W), np.float32)
cv2.ellipse(opening, (fc[0], fc[1] + int(ph * 0.02)), (int(pw * 0.3), int(ph * 0.43)), 0, 0, 360, 1.0, -1)
opening = cv2.GaussianBlur(opening, (0, 0), 16)
hood = np.clip(hood - opening, 0, 1)
hood = cv2.GaussianBlur(hood, (0, 0), 5)[..., None] * 0.96
hood_col = np.zeros((H, W, 3), np.float32) + np.array([16, 12, 18], np.float32)
# Dobras e brilho vermelho na borda interna do capuz
edge = cv2.GaussianBlur(opening, (0, 0), 10) * (1 - opening)
hood_col += np.array([10, 10, 60], np.float32) * (edge / max(edge.max(), 1e-3))[..., None]
for x in np.linspace(W * 0.1, W * 0.9, 7):
    fold = np.exp(-((np.arange(W)[None, :] - x) / 18.0) ** 2)
    hood_col += np.array([16, 14, 20], np.float32) * fold[..., None]
art = art * (1 - hood) + hood_col * hood
# Bordas metálicas da gola (fio de luz vermelha)
cv2.polylines(art, [pts[1:-1]], False, (70, 60, 200), 3, cv2.LINE_AA)
# Placas de ombro
for sx in (-1, 1):
    c = (int(W * 0.5 + sx * W * 0.33), int(H * 0.9))
    cv2.ellipse(art, c, (95, 34), sx * 12, 180, 360, (40, 36, 42), -1, cv2.LINE_AA)
    cv2.ellipse(art, c, (95, 34), sx * 12, 190, 350, (120, 110, 160), 2, cv2.LINE_AA)
# Emblema da Armada do Caos: estrela de 8 pontas vermelha no peito
ec = np.array([W * 0.5, H * 0.935])
star = []
for k in range(16):
    r = 26 if k % 2 == 0 else 10
    a = k * np.pi / 8 - np.pi / 2
    star.append(ec + r * np.array([np.cos(a), np.sin(a)]))
glow = np.zeros((H, W), np.float32)
cv2.fillPoly(glow, [np.array(star, np.int32)], 1.0)
glow = cv2.GaussianBlur(glow, (0, 0), 9)
art += np.array([20, 30, 255], np.float32) * glow[..., None] * 1.6
cv2.fillPoly(art, [np.array(star, np.int32)], (40, 40, 235), cv2.LINE_AA)

# ---------------- Vinheta e linhas de transmissão ----------------
vig = np.clip(1.25 - d * 1.5, 0.2, 1)[..., None]
art = art * vig
art[::5] *= 0.88
out = cv2.resize(art.clip(0, 255).astype(np.uint8), (300, 360), interpolation=cv2.INTER_AREA)
cv2.imwrite(OUT, out, [cv2.IMWRITE_JPEG_QUALITY, 88])
print('ok', OUT)
