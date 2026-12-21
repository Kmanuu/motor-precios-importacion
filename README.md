<h1 align="center">Motor de precios para moda importada</h1>

<p align="center">
  <b>Del precio del proveedor al precio de venta, al céntimo.</b><br>
  Librería en TypeScript que calcula el coste real de cada prenda importada (cambio de moneda, flete por peso o volumen, seguro y gastos), propone el precio de venta para un margen y aplica el descuento por look.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript_strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Zod-3E67B1?style=flat-square&logo=zod&logoColor=white" alt="Zod">
  <img src="https://img.shields.io/badge/Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest">
</p>

---

## El problema

Una tienda pequeña que compra ropa fuera suele poner el precio a ojo. Entre el cambio de moneda, el flete (que se cobra por peso real o por peso volumétrico, lo que sea mayor), el seguro y los gastos, el coste real de una prenda puede duplicar su precio de origen. Sin calcularlo, es fácil vender con pérdidas sin darse cuenta.

## Qué hace

- **Coste aterrizado por unidad**: reparte el flete de cada caja entre las prendas según lo que ocupa cada una, no a partes iguales.
- **Peso volumétrico**: una caja de 60×45×42 cm que pesa 17,28 kg se factura por 19 kg, porque manda el volumen.
- **Precio de venta para un margen**, llevado a una escalera de precios (19, 22, 25… 39, 42…) para que los precios queden redondos.
- **Descuento por look**: un outfit de varias prendas comparte un solo coste de venta, así que se puede vender más barato que las piezas sueltas sin perder margen.
- **Dinero siempre en céntimos enteros** y repartos por el método del mayor resto, para que los totales cuadren al céntimo.
- **Validación con zod** compartida entre la API y los formularios, y **códigos cortos** de prenda y de reserva (`TOP-02`, `FIT-01`, `R-7K2QX`) pensados para dictarse por mensaje sin errores.

## Ejemplo con los supuestos de prueba

Con las tarifas de ejemplo (hipótesis, no una cotización real):

| Caso | Resultado |
|---|---|
| Sudadera de ¥88 (11,49 € al cambio) | Cuesta **20,77 €** puesta aquí: ×1,81 sobre su precio de origen |
| Gorra de 120 g apilada | Ocupa como 375 g y sale a **×2,29**, el multiplicador más alto del envío |
| Sudadera al 40 % de margen | Precio **39 €**, margen real del 40,3 % tras la escalera de precios |
| Look de sudadera, camiseta y vaquero | **110 €** suelto, **99 €** como look, con un 41,7 % de margen |

Estas cifras no están escritas a mano: las calcula el motor con los datos de sus tests, y hay pruebas "de oro" que comprueban que salen exactas.

## Estructura

```
pricing/      Motor de precios: tarifas, coste aterrizado, escalera, looks y dinero en céntimos
codes/        Códigos cortos de prenda, look y reserva, y enlaces de WhatsApp
validation/   Esquemas zod y reglas para publicar una prenda
types.ts      Tipos compartidos con la API y la web
```

## Uso

```bash
npm install
npm test          # Vitest
npm run typecheck # TypeScript strict
```

## Contexto

Es el paquete compartido de una tienda de moda local que monté como proyecto propio: un monorepo con una API en Express 5 + Prisma + MySQL y una web en React 19, con 205 tests en total. El resto de la tienda está en un repositorio privado; este paquete se publica aparte porque es la parte con más lógica y se entiende sola.

Lo he desarrollado con Claude Code, definiendo yo las reglas de negocio y revisando y probando cada cálculo.

## Autor

**Manuel Laguna Prieto** · Técnico Superior en DAW · [LinkedIn](https://www.linkedin.com/in/manuel-laguna-687518376) · manuellagunaprieto74@gmail.com
