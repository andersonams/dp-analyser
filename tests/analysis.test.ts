import { describe, expect, it } from 'vitest'
import { classify, parsePage, checkIdentities, type Row, type Item } from '../src/lib/analysis'
const row = (punches: string[], extra: Partial<Row> = {}): Row => ({ name: 'Pessoa', registration: '', page: 1, date: '01/01/2026', punches, observation: '', ...extra })
describe('classificação', () => {
  it.each([['12:01','13:00',59,'less'], ['12:00','13:00',60,'equal'], ['12:00','13:01',61,'more'], ['12:54','14:48',114,'more']] as const)('%s a %s', (a,b,minutes,category) => expect(classify(row(['07:00',a,b,'19:00']))).toMatchObject({ minutes, category }))
  it('mantém pendências em aberto', () => {
    expect(classify(row(['06:55','15:25','16:25']))).toMatchObject({category:'review',minutes:null})
    expect(classify(row(['07:00','13:00','12:00','17:00']))).toMatchObject({category:'review',minutes:null})
    expect(classify(row(['07:00','12:00','13:00','17:00'], {observation:'Pausa incerta'}))).toMatchObject({category:'review',minutes:null})
    expect(classify(row(['07:00','12:00','13:00','17:00'], {issue:'Identificação incerta'}))).toMatchObject({category:'failure',minutes:null})
    expect(classify(row([]))).toMatchObject({category:'empty',minutes:null})
  })
})
const item = (str: string,x:number,y:number):Item => ({str,transform:[1,0,0,1,x,y],width:10})
const base = [item('Nome:',4,780),item('Pessoa',38,780),item('Matrícula:',4,740),item('Período:',4,720),item('01/01/2026 a 02/01/2026',47,720),item('Data',22,700),item('Pontos',109,700),item('FA',309,700),item('01/01 Qui',18,690),item('07:00 12:00 13:00 17:00',85,690),item('09:00',378,690),item('02/01 Sex',18,675)]
it('lê batidas e célula vazia sem incluir totais, mesmo sem matrícula', () => { const result = parsePage(base,1); expect(result.diagnostics).toEqual([]); expect(result.rows.map(r => r.punches)).toEqual([['07:00','12:00','13:00','17:00'],[]]); expect(result.rows[0]?.registration).toBe('') })
it('diagnostica página sem texto e coluna deslocada', () => { expect(parsePage([],2).diagnostics[0]?.reason).toContain('sem texto'); expect(parsePage(base.map(i => i.str === 'Pontos' ? item('Pontos',200,700) : i),3).diagnostics[0]?.reason).toContain('coluna') })
it('acompanha o deslocamento dos cabeçalhos e rejeita cabeçalhos ambíguos', () => {
  const shifted = base.map(i => ({ ...i, transform: [...i.transform.slice(0, 4), i.transform[4]! + 18, i.transform[5]!] }))
  expect(parsePage(shifted, 1).rows[0]?.punches).toEqual(['07:00', '12:00', '13:00', '17:00'])
  expect(parsePage([...base, item('Pontos', 112, 700)], 1).diagnostics[0]?.reason).toContain('ambíguo')
  expect(parsePage([...base, item('Período:', 4, 600), item('01/06/2025 a 30/11/2025', 47, 600)], 1).diagnostics[0]?.reason).toContain('ambíguo')
  expect(parsePage(base.filter(i => i.str !== 'FA'), 1).diagnostics[0]?.reason).toContain('coluna')
})
it('diagnostica datas ausentes e duplicadas', () => { const r = parsePage([...base.filter(i => !i.str.startsWith('02/01')),item('01/01 Qui',18,660)],1); expect(r.diagnostics.map(d=>d.reason).join()).toMatch(/ausentes.*duplicadas/); expect(r.rows.every(r => r.issue === 'Data duplicada')).toBe(true) })

it('sinaliza horários fora da coluna e identidades conflitantes', () => { const shifted = parsePage([...base.filter(i => i.str !== '07:00 12:00 13:00 17:00'), item('07:00 12:00 13:00 17:00', 170, 690)], 1); expect(shifted.rows[0]?.issue).toContain('fora da coluna'); const rows = [row([], {registration:'42', name:'Pessoa A'}), row([], {registration:'42', name:'Pessoa B', page:2})]; expect(checkIdentities(rows)).toHaveLength(2); expect(rows.every(r => classify(r).category === 'failure')).toBe(true) })
