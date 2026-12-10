import type { CSSProperties } from 'react'
import andrey from '../assets/case-02/andrey.png'
import lounge from '../assets/office/lounge.jpg'
import { heroName } from '../data/heroIdentity'
import { homeHeroSprites } from '../data/heroSprites'
import { tuesdayLoungeFadeDuration, tuesdayLoungeLines, type TuesdayLoungeStep } from '../data/sundayEvening'
import { VNDialogBox } from './VNDialogBox'
import './InternshipEnding.css'
import './TuesdayLounge.css'

export function TuesdayLounge({ step, paused, next }: {
  step: TuesdayLoungeStep
  paused: boolean
  next: () => void
}) {
  const line = tuesdayLoungeLines[step]
  const transition = step === 'tuesdayLoungeReveal' ? 'in' : step === 'tuesdayLoungeFade' ? 'out' : undefined

  return <main className="internship-ending tuesday-lounge" data-paused={paused} aria-label="Лаундж-зона главного офиса">
    <div className="internship-ending__lobby">
      <img className="internship-ending__lobby-background" src={lounge} alt="" draggable={false} />
      <img className="internship-ending__andrey tuesday-lounge__andrey" src={andrey} alt="Андрей" draggable={false} />
      <img className="internship-ending__hero tuesday-lounge__hero" src={homeHeroSprites.idle.left} alt={heroName} draggable={false} />
    </div>
    {line && <VNDialogBox key={step} thought={{ speaker: 'Андрей', text: line, label: 'Разговор в лаундж-зоне', blocked: paused, onNext: next }} />}
    {transition && <div className="internship-ending__black workday-fade" data-direction={transition}
      style={{ '--desk-transition-duration': `${tuesdayLoungeFadeDuration}ms` } as CSSProperties} aria-hidden="true" />}
  </main>
}
