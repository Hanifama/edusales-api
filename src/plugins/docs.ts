import fastifySwagger from '@fastify/swagger';
import fastifyApiReference from '@scalar/fastify-api-reference';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import fp from 'fastify-plugin';

// Menyajikan OpenAPI JSON di /openapi.json dan Scalar UI di /docs.
// Daftarkan plugin ini SEBELUM modul-modul rute agar semua rute tercatat.
export const docsPlugin = fp(async (app) => {
  await app.register(fastifySwagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Edusales API',
        version: '0.1.0',
        description: 'Dokumentasi REST API Edusales',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.get('/openapi.json', { schema: { hide: true } }, () => app.swagger());

  await app.register(fastifyApiReference, {
    routePrefix: '/docs',
    configuration: {
      spec: { url: '/openapi.json' },
      theme: 'purple',
      layout: 'modern',
      metaData: { title: 'Edusales API' },
      // Tampilan minimal: yang hidup hanya sidebar, pencarian, dan coba endpoint.
      // Hapus/ubah baris di bawah untuk mengembalikan fitur yang disembunyikan.
      showSidebar: true,
      hideClientButton: true,
      hideDownloadButton: true,
      hideModels: true,
      showDeveloperTools: 'never',
      telemetry: false,
      defaultHttpClient: { targetKey: 'shell', clientKey: 'curl' },
    },
  });
});
