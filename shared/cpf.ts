export function normalizeCpf(value: string): string | null {
  const cpf = value.replace(/\D/g, '')
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return null
  const check = (length: number) => {
    let sum = 0
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i)
    const digit = (sum * 10) % 11
    return (digit === 10 ? 0 : digit) === Number(cpf[length])
  }
  return check(9) && check(10) ? cpf : null
}
