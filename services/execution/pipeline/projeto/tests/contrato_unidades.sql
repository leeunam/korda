{{ config(store_failures=true) }}
-- Unidade e casas decimais das colunas exportadas (vars.contrato_unidades).
-- Casas: o valor gravado não pode ter mais casas que o contrato (1948.0599999999997 falha; 1948.06 passa).
-- Unidade: conferida por relação entre colunas, sem valores esperados:
--   ocupacao é fração da carga pela capacidade; custos estão em reais, iguais aos centavos de prata_rateios / 100;
--   os KPIs em porcentagem e em reais batem com o detalhe. Tolerância de meia unidade da última casa.
{% set tol4 = 0.0000501 %}
{% for tabela, campos in var('contrato_unidades').items() %}
    {% for campo, regra in campos.items() %}
        select '{{ tabela }}' as tabela, '{{ campo }}' as campo, 'no máximo {{ regra.casas }} casas' as regra,
            cast(exemplo as varchar) as exemplo
        from (
            select count(*) as n, min(r.{{ campo }}) as exemplo
            from {{ ref(tabela) }} as r
            where r.{{ campo }} is not null and r.{{ campo }} <> round(r.{{ campo }}, {{ regra.casas }})
        ) as casas
        where n > 0
        union all
    {% endfor %}
{% endfor %}
select 'ouro_por_viagem' as tabela, 'ocupacao' as campo, 'fração carga / capacidade' as regra,
    cast(exemplo as varchar) as exemplo
from (
    select count(*) as n, min(v.viagem_id) as exemplo
    from {{ ref('ouro_por_viagem') }} as v
    where v.capacidade > 0 and abs(v.ocupacao - v.carga * 1.0 / v.capacidade) > {{ tol4 }}
) as ocupacao
where n > 0
union all
select 'ouro_por_pedido' as tabela, 'custo_frete_rateado' as campo, 'reais = centavos de prata_rateios / 100' as regra,
    cast(exemplo as varchar) as exemplo
from (
    select count(*) as n, min(p.pedido_id) as exemplo
    from {{ ref('ouro_por_pedido') }} as p
    left join (
        select pedido_id, sum(centavos) as centavos from {{ ref('prata_rateios') }} group by pedido_id
    ) as rt on rt.pedido_id = p.pedido_id
    where abs(coalesce(p.custo_frete_rateado, 0) * 100 - coalesce(rt.centavos, 0)) > 0.5
) as rateado
where n > 0
union all
select 'ouro_por_viagem' as tabela, 'custo_frete_total' as campo, 'reais = soma dos pedidos elegíveis a custo' as regra,
    cast(exemplo as varchar) as exemplo
from (
    select count(*) as n, min(v.viagem_id) as exemplo
    from {{ ref('ouro_por_viagem') }} as v
    left join (
        select viagem_id, sum(custo_frete_rateado) as reais
        from {{ ref('ouro_por_pedido') }}
        where cast(elegivel_custo as integer) = 1
        group by viagem_id
    ) as pp on pp.viagem_id = v.viagem_id
    where abs(coalesce(v.custo_frete_total, 0) - coalesce(pp.reais, 0)) > 0.005
) as total
where n > 0
union all
select 'ouro_kpis' as tabela, campo, regra, cast(encontrado as varchar) as exemplo
from (
    select 'custo_frete_por_entrega' as campo, 'reais por entrega elegível' as regra, k.custo_frete_por_entrega as encontrado,
        abs(k.custo_frete_por_entrega - d.reais / d.n_custo) > {{ tol4 }} as falhou
    from (select * from {{ ref('ouro_kpis') }}) as k cross join (
        select sum(case when cast(elegivel_custo as integer) = 1 then custo_frete_rateado else 0 end) as reais,
            sum(cast(elegivel_custo as integer)) as n_custo,
            sum(case when cast(elegivel_otif as integer) = 1 then cast(otif as integer) else 0 end) as otif,
            sum(cast(elegivel_otif as integer)) as n_otif
        from {{ ref('ouro_por_pedido') }}
    ) as d
    where d.n_custo > 0
    union all
    select 'otif_pct', 'porcentagem de 0 a 100 das entregas elegíveis', k.otif_pct,
        abs(k.otif_pct - 100.0 * d.otif / d.n_otif) > {{ tol4 }}
    from (select * from {{ ref('ouro_kpis') }}) as k cross join (
        select sum(case when cast(elegivel_otif as integer) = 1 then cast(otif as integer) else 0 end) as otif,
            sum(cast(elegivel_otif as integer)) as n_otif
        from {{ ref('ouro_por_pedido') }}
    ) as d
    where d.n_otif > 0
    union all
    select 'ocupacao_pct', 'porcentagem de 0 a 100 (soma das cargas / soma das capacidades)', k.ocupacao_pct,
        abs(k.ocupacao_pct - 100.0 * d.carga / d.capacidade) > {{ tol4 }}
    from (select * from {{ ref('ouro_kpis') }}) as k cross join (
        select sum(carga) as carga, sum(capacidade) as capacidade from {{ ref('ouro_por_viagem') }}
    ) as d
    where d.capacidade > 0
) as kpis
where falhou
