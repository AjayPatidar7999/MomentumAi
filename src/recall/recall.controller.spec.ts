import { Test, TestingModule } from '@nestjs/testing';
import { RecallController } from './recall.controller';

describe('RecallController', () => {
  let controller: RecallController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [RecallController],
    }).compile();

    controller = module.get<RecallController>(RecallController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
