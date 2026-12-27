import { useState } from 'preact/hooks'
import { Choices, Heading } from '../wings/elements.tsx'
import type { ExhibitProps } from '../wings/Room.tsx'
import type { Medium } from './frontier.ts'
import { Images } from './Images.tsx'
import { Speech } from './Sound.tsx'
import { TextMatch } from './Text.tsx'
import './arena.css'

const options = [
  ['image', 'Image'],
  ['audio', 'Audio'],
  ['text', 'Text'],
] as const
const rooms = { image: Images, audio: Speech, text: TextMatch }
export default function Arena({ motion }: ExhibitProps) {
  const [medium, select] = useState<Medium>('image')
  const Exhibit = rooms[medium]
  return (
    <div class="room-stage split-stage arena-stage">
      <div class="arena-heading">
        <Heading
          route="arena"
          tag="Rate and distortion"
          title={
            <>
              The Compression <br />
              <em>Arena</em>
            </>
          }
        >
          How much would you send if the receiver already knew the model? Count the decoder and the
          answer can change.
        </Heading>
        <Choices label="Medium" value={medium} options={options} onChange={select} />
      </div>
      <Exhibit motion={motion} />
    </div>
  )
}
