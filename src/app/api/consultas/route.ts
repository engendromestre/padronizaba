import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calcularTotais, consultaSchema } from "@/lib/schemas/consulta";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.empresaId) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = consultaSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const data = parsed.data;
    const totais = calcularTotais(data);

    // Impede que pendências de um usuário sejam gravadas
    // como se pertencessem ao usuário atualmente autenticado.
    if (
      data.offlineUserId &&
      data.offlineUserId !== session.user.id
    ) {
      return NextResponse.json(
        {
          error:
            "Este registro de abate offline pertence a outro usuário. Entre na conta original para sincronizá-lo.",
        },
        { status: 403 }
      );
    }

    // Idempotência: não criar novamente uma consulta já sincronizada.
    if (data.offlineId) {
      const existente = await prisma.consulta.findUnique({
        where: {
          empresaId_offlineId: {
            empresaId: session.user.empresaId,
            offlineId: data.offlineId,
          },
        },
        select: { id: true },
      });

      if (existente) {
        return NextResponse.json(
          { id: existente.id, jaExistia: true },
          { status: 200 }
        );
      }
    }

    const parceiroIds = data.clienteParceiroId ?? []; // agora é array

    // 🔒 Integridade: dono não pode estar na própria lista de parceiros
    if (parceiroIds.includes(data.clienteId)) {
      return NextResponse.json(
        { error: "O cliente proprietário não pode ser adicionado como parceiro." },
        { status: 400 }
      );
    }

    // 🔒 Integridade: sem duplicados na lista (defesa extra; @@unique cobre no banco também)
    if (new Set(parceiroIds).size !== parceiroIds.length) {
      return NextResponse.json(
        { error: "Há clientes parceiros duplicados na lista." },
        { status: 400 }
      );
    }

    // Calcula os grupos a notificar: dono + todos os parceiros
    const clienteIds = [data.clienteId, ...parceiroIds];
    const fazendaVinculada = await prisma.clienteFazenda.findFirst({
      where: {
        fazendaId: data.fazendaId,
        clienteId: { in: clienteIds },
        fazenda: { deletedAt: null },
        cliente: { deletedAt: null },
      },
      select: { id: true },
    });
    if (!fazendaVinculada) {
      return NextResponse.json(
        { error: "A fazenda selecionada não está vinculada ao cliente ou a um parceiro deste registro de abate." },
        { status: 400 }
      );
    }

    const gruposParaNotificar = await prisma.grupoWhatsapp.findMany({
      where: {
        clientes: { some: { clienteId: { in: clienteIds } } },
        ativo: true,
        deletedAt: null,
      },
      select: { id: true },
    });

    const consulta = await prisma.consulta.create({
      data: {
        offlineId: data.offlineId ?? null,
        empresaId: session.user.empresaId,
        clienteId: data.clienteId,
        fazendaId: data.fazendaId,
        consultorId: session.user.id,
        frigorificoId: data.frigorificoId,
        categoriaAnimalId: data.categoriaAnimalId,
        dataAbate: new Date(data.dataAbate),
        qtdAnimais: Number(data.qtdAnimais),
        sexoAnimais: data.sexoLote,
        pesoVivoKg: data.pesoVivoKg,
        pesoTotalLoteKg: data.pesoTotalLoteKg,
        pesoCarcacaKg: data.pesoCarcacaKg,
        mediaArroba: totais.mediaArroba,
        rcPercentual: totais.rcPercentual,
        dentes0: data.dentes0,
        dentes2: data.dentes2,
        dentes4: data.dentes4,
        dentes6: data.dentes6,
        dentes8: data.dentes8,
        dentes0Pct: totais.dentes0Pct,
        dentes2Pct: totais.dentes2Pct,
        dentes4Pct: totais.dentes4Pct,
        dentes6Pct: totais.dentes6Pct,
        dentes8Pct: totais.dentes8Pct,
        gordura1: data.gordura1,
        gordura2: data.gordura2,
        gordura3: data.gordura3,
        gordura4: data.gordura4,
        gordura5: data.gordura5,
        gordura1Pct: totais.gordura1Pct,
        gordura2Pct: totais.gordura2Pct,
        gordura3Pct: totais.gordura3Pct,
        gordura4Pct: totais.gordura4Pct,
        gordura5Pct: totais.gordura5Pct,
        penalizacoes: data.penalizacoes,
        dif: data.dif,
        escoreRuminal: data.escoreRuminal,
        perdaVacinalKg: data.perdaVacinalKg,
        bezerrosP: data.bezerrosP,
        bezerrosM: data.bezerrosM,
        bezerrosG: data.bezerrosG,
        contaminacaoGiKg: data.contaminacaoGiKg,
        hematomasKg: data.hematomasKg,
        deslocamento: data.deslocamento,
        relatorioAbate: data.relatorioAbate,
        gruposNotificados: {
          connect: gruposParaNotificar.map((g) => ({ id: g.id })),
        },
        ...(parceiroIds.length > 0 && {
          parceiros: {
            create: parceiroIds.map((clienteId: string) => ({ clienteId })),
          },
        }),
      },
    });

    if (process.env.N8N_WEBHOOK_URL) {
      fetch(process.env.N8N_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consultaId: consulta.id }),
      }).catch((e) => console.error("Erro silencioso n8n:", e));
    }

    return NextResponse.json({ id: consulta.id }, { status: 201 });
  } catch (error) {
    console.error("Erro ao processar consulta:", error);
    return NextResponse.json(
      { error: "Erro interno ao salvar os dados." },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "10"), 50);
    const page = Math.max(parseInt(searchParams.get("page") || "1"), 1);
    const skip = (page - 1) * limit;

    const { role, id: userId, empresaId, clienteId } = session.user

    // Filtro por role — multi-tenant
    const filtroRole = (() => {
      switch (role) {
        case "SUPER_ADMIN":
          return {}
        case "ADMIN":
          return { empresaId: empresaId! }
        case "CONSULTOR":
          return { empresaId: empresaId!, consultorId: userId }
        case "CLIENTE":
          return {
            OR: [
              { clienteId: clienteId! },
              { parceiros: { some: { clienteId: clienteId! } } },
            ],
          }
        default:
          return { id: "none" } // bloqueia
      }
    })()

    const where = {
      ...filtroRole,
      status: "ENVIADA" as const,  // 👈 exclui canceladas
      deletedAt: null,              // 👈 soft delete
    }

    const [consultas, total] = await prisma.$transaction([
      prisma.consulta.findMany({
        where,
        include: {
          cliente: { select: { nomeProdutor: true } },
          fazenda: { select: { nome: true } },
          frigorifico: { select: { nome: true } },
          categoriaAnimal: { select: { nome: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.consulta.count({ where }),
    ]);

    return NextResponse.json({
      data: consultas,
      pagination: {
        total,
        page,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Erro ao buscar consultas:", error);
    return NextResponse.json({ error: "Erro ao buscar dados." }, { status: 500 });
  }
}