FROM public.ecr.aws/lambda/python:3.12

RUN pip install --no-cache-dir \
    pandas numpy matplotlib mplfinance python-dateutil psycopg2-binary requests

COPY report.py adapter.py rrg.py handler.py ${LAMBDA_TASK_ROOT}/

CMD ["handler.lambda_handler"]
