import { HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { v4 as uuidv4 } from 'uuid';

import { REQUEST_ID_TOKEN_HEADER } from '../constants';
import { AppLogger } from '../logger/logger.service';
import { AllExceptionsFilter } from './all-exceptions.filter';

const mockMessage1 = 'mock exception string';
const mockMessage2 = { hello: 'world', hi: 'joe' };
const mockMessage3 = 'Something is very wrong';

const mockException1 = new HttpException(mockMessage1, HttpStatus.NOT_FOUND);
const mockException2 = new HttpException(mockMessage2, HttpStatus.BAD_REQUEST);
const mockError = new Error(mockMessage3);

describe('AllExceptionsFilter', () => {
  let mockContext: any;
  let mockRequest: any;
  let mockResponse: any;

  const mockConfigService = {
    get: () => 'development',
  };
  const mockedLogger = {
    warn: jest.fn().mockReturnThis(),
    setContext: jest.fn().mockReturnThis(),
  };
  const mockedAudit = { record: jest.fn() };
  const mockedModuleRef = { get: jest.fn(() => mockedAudit) };
  let filter: AllExceptionsFilter<any>;

  beforeEach(async () => {
    /** mock request object */
    mockRequest = {
      headers: {},
      url: 'mock-url',
      header: jest.fn(),
    };
    mockRequest.headers[REQUEST_ID_TOKEN_HEADER] = uuidv4();

    /** mock response object */
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    /** mock execution context */
    mockContext = {
      switchToHttp: () => ({
        getRequest: () => mockRequest,
        getResponse: () => mockResponse,
      }),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        AllExceptionsFilter,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: AppLogger, useValue: mockedLogger },
        { provide: ModuleRef, useValue: mockedModuleRef },
      ],
    }).compile();

    // config = moduleRef.get<ConfigService>(ConfigService);
    filter = moduleRef.get<AllExceptionsFilter<any>>(AllExceptionsFilter);
  });

  it('should be defined', async () => {
    expect(filter).toBeDefined();
  });

  it('should handle both HttpException and unhandled Error', async () => {
    filter.catch(mockException1, mockContext);
    expect(mockResponse.status).toBeCalled();
    expect(mockResponse.json).toBeCalled();

    filter.catch(mockError, mockContext);
    expect(mockResponse.status).toBeCalled();
    expect(mockResponse.json).toBeCalled();
  });

  it('should handle HttpException with right status code', async () => {
    filter.catch(mockException1, mockContext);
    expect(mockResponse.status).toBeCalledWith(HttpStatus.NOT_FOUND);

    filter.catch(mockException2, mockContext);
    expect(mockResponse.status).toBeCalledWith(HttpStatus.BAD_REQUEST);
  });

  it('should handle unhandled error with status code 500', async () => {
    filter.catch(mockError, mockContext);
    expect(mockResponse.status).toBeCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  });

  it('should handle exception with plain string message', async () => {
    filter.catch(mockException1, mockContext);
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          statusCode: HttpStatus.NOT_FOUND,
          message: mockMessage1,
        }),
      }),
    );
  });

  it('should hoist validation field messages into message on a 400', () => {
    // Nest builds this body for a class-validator failure; the exception message
    // stays "Bad Request Exception", which is what the frontend used to show.
    const exception = new HttpException(
      {
        statusCode: HttpStatus.BAD_REQUEST,
        message: [
          'username must be longer than or equal to 6 characters',
          'email must be an email',
        ],
        error: 'Bad Request',
      },
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockContext);

    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          message:
            'username must be longer than or equal to 6 characters; email must be an email',
          details: expect.objectContaining({ error: 'Bad Request' }),
        }),
      }),
    );
  });

  it('should leave a 400 message alone when the body carries no field text', () => {
    const exception = new HttpException(
      { statusCode: HttpStatus.BAD_REQUEST, message: 'Bad Request' },
      HttpStatus.BAD_REQUEST,
    );

    filter.catch(exception, mockContext);

    // Nothing to hoist, so the exception's own message survives untouched.
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ message: 'Bad Request' }),
      }),
    );
  });

  it('should handle exception with object type message', async () => {
    filter.catch(mockException2, mockContext);
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          details: mockMessage2,
        }),
      }),
    );
  });

  it('should respond with Error message in development mode', async () => {
    // const configSpy = jest
    //   .spyOn(config, 'get')
    //   .mockImplementation(() => 'development');

    filter.catch(mockError, mockContext);
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: mockMessage3,
        }),
      }),
    );

    // configSpy.mockClear();
  });

  it('should suppress Error message in production mode', async () => {
    const configSpy = jest
      .spyOn(mockConfigService, 'get')
      .mockImplementation(() => 'production');

    filter.catch(mockError, mockContext);
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Internal server error',
        }),
      }),
    );

    configSpy.mockClear();
  });

  it('should contain request id in response', async () => {
    filter.catch(mockMessage1, mockContext);
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          requestId: mockRequest.headers[REQUEST_ID_TOKEN_HEADER],
        }),
      }),
    );
  });

  it('should contain request path in response', async () => {
    filter.catch(mockMessage1, mockContext);
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          path: mockRequest.url,
        }),
      }),
    );
  });

  it('should contain timestamp in response', async () => {
    const mockDate = new Date();

    const dateSpy = jest
      .spyOn(global, 'Date')
      .mockImplementation(() => mockDate);

    filter.catch(mockException1, mockContext);
    expect(mockResponse.status).toBeCalledWith(HttpStatus.NOT_FOUND);
    expect(mockResponse.json).toBeCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          timestamp: mockDate.toISOString(),
        }),
      }),
    );
    dateSpy.mockClear();
  });

  it('should audit failed mutations but not failed reads', async () => {
    const postCtx = {
      switchToHttp: () => ({
        getRequest: () => ({
          ...mockRequest,
          method: 'POST',
          url: '/api/v1/auth/login',
          body: { username: 'intruder' },
          params: {},
        }),
        getResponse: () => mockResponse,
      }),
    };
    filter.catch(new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED), postCtx as any);
    expect(mockedAudit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'POST', outcome: 'error', statusCode: 401 }),
    );

    mockedAudit.record.mockClear();
    const getCtx = {
      switchToHttp: () => ({
        getRequest: () => ({ ...mockRequest, method: 'GET', url: '/api/v1/users' }),
        getResponse: () => mockResponse,
      }),
    };
    filter.catch(new HttpException('Forbidden', HttpStatus.FORBIDDEN), getCtx as any);
    expect(mockedAudit.record).not.toHaveBeenCalled();
  });
});
