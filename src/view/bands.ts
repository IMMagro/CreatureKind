import { Rectangle, Texture, type TextureSource } from 'pixi.js'
import { covering } from './covering.ts'

/**
 * Una sagoma grande e tondeggiante divisa in fasce, ognuna larga quanto basta. La scheda grafica fonde anche i
 * pixel trasparenti: per le nubi, che da lontano coprono più volte lo schermo, i margini vuoti erano gran parte
 * del costo. Ogni fascia ricorda la posizione nell'immagine intera, quindi si disegna alle stesse coordinate.
 */
export function bands(canvas: HTMLCanvasElement, source: TextureSource) {
  const { width, height } = canvas
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
  return covering((x, y) => data[(y * width + x) * 4 + 3] > 0, width, height).map(
    ({ x, y, w, h }) =>
      new Texture({
        source,
        frame: new Rectangle(x, y, w, h),
        orig: new Rectangle(0, 0, width, height),
        trim: new Rectangle(x, y, w, h),
      }),
  )
}
