const express = require('express');
const controller = require('./boards.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const {
  createBoardSchema,
  updateBoardSchema,
  createGradeSchema,
  createExamPatternSchema,
  updateExamPatternSchema,
} = require('./boards.schema');

const boardsRouter = express.Router();
boardsRouter.use(authenticate);

boardsRouter.get('/', controller.listBoards);
boardsRouter.post('/', authorize('super_admin'), validate(createBoardSchema), controller.createBoard);
boardsRouter.patch('/:id', authorize('super_admin'), validate(updateBoardSchema), controller.updateBoard);
boardsRouter.get('/:boardId/grades', controller.listGrades);
boardsRouter.post('/:boardId/grades', authorize('super_admin'), validate(createGradeSchema), controller.createGrade);

const examPatternsRouter = express.Router();
examPatternsRouter.use(authenticate);

examPatternsRouter.get('/', controller.listExamPatterns);
examPatternsRouter.post(
  '/',
  authorize('super_admin'),
  validate(createExamPatternSchema),
  controller.createExamPattern
);
examPatternsRouter.patch(
  '/:id',
  authorize('super_admin'),
  validate(updateExamPatternSchema),
  controller.updateExamPattern
);
examPatternsRouter.delete('/:id', authorize('super_admin'), controller.deleteExamPattern);

module.exports = { boardsRouter, examPatternsRouter };
