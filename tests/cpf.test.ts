import { expect, it } from 'vitest'
import { normalizeCpf } from '../shared/cpf'

it('normaliza e valida o CPF sem aceitar números incompletos ou inválidos', () => {
  expect(normalizeCpf('529.982.247-25')).toBe('52998224725')
  expect(normalizeCpf('529.982.247-24')).toBeNull()
  expect(normalizeCpf('111.111.111-11')).toBeNull()
  expect(normalizeCpf('529.982')).toBeNull()
})
