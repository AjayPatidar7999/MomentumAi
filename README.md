# Momentum API

A backend application built with NestJS, following best practices for scalable web API applications.

## Technologies

- **Framework**: NestJS
- **Database**: MySQL / PostgreSQL (Planned)
- **ORM**: TypeORM / Prisma (Planned)
- **Authentication**: JWT / OAuth (Planned)
- **Other**: Supabase, Vector DB (Planned)

## Architecture

The project follows a modular architecture where each feature is encapsulated in its own module.
Each module consists of:
- **Controller**: Handles incoming requests and returns responses.
- **Service**: Contains business logic.
- **Repository**: Handles data access and database interactions.
- **DTOs**: Data Transfer Objects for input validation and response formatting.

### Folder Structure

```
src/
  modules/
    feature-name/
      dto/
        create-feature.dto.ts
        feature-response.dto.ts
      feature.controller.ts
      feature.service.ts
      feature.repository.ts
      feature.module.ts
  app.module.ts
  main.ts
```

## Getting Started

### Installation

```bash
$ npm install
```

### Running the app

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Test

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```
