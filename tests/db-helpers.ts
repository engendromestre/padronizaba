import { PrismaClient } from '../src/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

export function assertTestDatabase() {
    const databaseUrl = process.env.DATABASE_URL
    if (!databaseUrl) {
        throw new Error('DATABASE_URL não definido; recusando limpar o banco.')
    }

    let databaseName: string
    try {
        databaseName = new URL(databaseUrl).pathname.slice(1)
    } catch {
        throw new Error('DATABASE_URL inválido; recusando limpar o banco.')
    }

    if (!databaseName.endsWith('_test')) {
        throw new Error(`Recusando limpar o banco "${databaseName}": o banco E2E deve terminar com "_test".`)
    }
}

export async function limparBanco() {
    assertTestDatabase()
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! })
    const prisma = new PrismaClient({ adapter })
    try {
        await prisma.auditoriaLog.deleteMany()
        await prisma.whatsAppLog.deleteMany()
        await prisma.consultaFinanceiro.deleteMany()
        await prisma.consulta.deleteMany()
        await prisma.grupoWhatsapp.deleteMany()
        await prisma.evolutionGrupoCache.deleteMany()
        await prisma.fazenda.deleteMany()
        await prisma.frigorifico.deleteMany()
        await prisma.cliente.deleteMany()
        await prisma.user.deleteMany()
        await prisma.empresa.deleteMany()
        await prisma.categoriaAnimal.deleteMany()
        await prisma.cidade.deleteMany()
        await prisma.estado.deleteMany()
    } finally {
        await prisma.$disconnect()
    }
}